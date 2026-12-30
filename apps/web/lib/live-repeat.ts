/**
 * Repeating live sessions. A session is stored as its first start (an ISO time in UTC), a time zone and an
 * optional repeat. Repeats keep the clock time in that zone, so "7pm Sydney" stays 7pm across daylight saving.
 * A skipped date still counts towards `count`, and a monthly
 * repeat on the 31st skips months without a 31st, as calendar files do.
 *
 * Plain functions with no imports, so the queue service keeps an identical copy
 * (apps/queue/src/domain/live-repeat.ts): change both together.
 */
export interface LiveRepeat {
    every: "day" | "week" | "month" | "year";
    // 1 = every, 2 = every other, and so on.
    interval?: number;
    // Monthly only: the same date each month, or the same weekday of the month (the first Tuesday).
    by?: "date" | "weekday";
    // Last date, "YYYY-MM-DD" (in the session's zone).
    until?: string;
    // Or a number of times, counting skipped dates.
    count?: number;
}

export interface RepeatingSession {
    startsAt?: string;
    durationMinutes?: number;
    timezone?: string;
    repeat?: LiveRepeat | null;
    // Dates ("YYYY-MM-DD") that don't happen.
    skip?: string[];
}

export interface Occurrence {
    start: Date;
    end: Date;
    // The session's own date, "YYYY-MM-DD" (in its zone); a stable key for this occurrence.
    date: string;
}

const DAY = 86400000;

const validZone = (zone?: string) => {
    if (!zone) return false;
    try {
        new Intl.DateTimeFormat("en-US", { timeZone: zone });
        return true;
    } catch {
        return false;
    }
};

/** The clock in a zone at an instant, as numbers. */
function clock(instant: number, zone: string) {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
    }).formatToParts(new Date(instant));
    const get = (type: string) =>
        Number(parts.find((part) => part.type === type)!.value);
    return {
        year: get("year"),
        month: get("month"),
        day: get("day"),
        hour: get("hour"),
        minute: get("minute"),
        second: get("second"),
    };
}

/** The instant at which the clock in `zone` reads this date and time. */
function zonedToInstant(
    year: number,
    month: number,
    day: number,
    hour: number,
    minute: number,
    zone: string,
) {
    const guess = Date.UTC(year, month - 1, day, hour, minute);
    const offset = (instant: number) => {
        const c = clock(instant, zone);
        return (
            Date.UTC(c.year, c.month - 1, c.day, c.hour, c.minute, c.second) -
            instant
        );
    };
    let instant = guess - offset(guess);
    instant = guess - offset(instant);
    return instant;
}

const dayText = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Every occurrence of a session between `from` and `horizon` (both in ms; defaults: everything up to
 * 400 days ahead). A session that doesn't repeat gives its one date, if it has one.
 */
export function sessionOccurrences(
    session: RepeatingSession,
    options: { from?: number; horizon?: number } = {},
): Occurrence[] {
    if (!session?.startsAt) return [];
    const first = new Date(session.startsAt).getTime();
    if (Number.isNaN(first)) return [];
    const zone = validZone(session.timezone) ? session.timezone! : "UTC";
    const minutes = session.durationMinutes || 60;
    const horizon = options.horizon ?? Date.now() + 400 * DAY;
    const make = (instant: number, date: string): Occurrence => ({
        start: new Date(instant),
        end: new Date(instant + minutes * 60000),
        date,
    });

    const repeat = session.repeat;
    const start = clock(first, zone);
    const startDate = `${String(start.year).padStart(4, "0")}-${String(start.month).padStart(2, "0")}-${String(start.day).padStart(2, "0")}`;
    if (!repeat?.every) {
        return [make(first, startDate)];
    }

    const firstDay = Date.UTC(start.year, start.month - 1, start.day);
    const step = Math.max(1, Math.floor(Number(repeat.interval)) || 1);
    const until = /^\d{4}-\d\d-\d\d$/.test(repeat.until ?? "")
        ? Date.parse(`${repeat.until}T00:00:00Z`)
        : Infinity;
    const count =
        Number(repeat.count) > 0 ? Number(repeat.count) : Infinity;
    const skip = new Set(session.skip ?? []);
    const weekday = new Date(firstDay).getUTCDay();
    const nth = Math.ceil(start.day / 7);

    const out: Occurrence[] = [];
    let made = 0;
    for (let i = 0; i < 3000 && made < count; i++) {
        let day: number;
        if (repeat.every === "day") {
            day = firstDay + i * step * DAY;
        } else if (repeat.every === "week") {
            day = firstDay + i * step * 7 * DAY;
        } else {
            const months = repeat.every === "year" ? i * step * 12 : i * step;
            const index = start.month - 1 + months;
            const year = start.year + Math.floor(index / 12);
            const month = ((index % 12) + 12) % 12;
            const monthStart = Date.UTC(year, month, 1);
            if (monthStart > horizon || monthStart > until) break;
            const daysInMonth = new Date(
                Date.UTC(year, month + 1, 0),
            ).getUTCDate();
            let dayOfMonth = start.day;
            if (repeat.every === "month" && repeat.by === "weekday") {
                dayOfMonth =
                    1 +
                    ((weekday - new Date(monthStart).getUTCDay() + 7) % 7) +
                    (nth - 1) * 7;
            }
            if (dayOfMonth > daysInMonth) continue;
            day = Date.UTC(year, month, dayOfMonth);
        }
        if (day > horizon || day > until) break;
        made++;
        const date = dayText(day);
        if (skip.has(date)) continue;
        const instant = zonedToInstant(
            new Date(day).getUTCFullYear(),
            new Date(day).getUTCMonth() + 1,
            new Date(day).getUTCDate(),
            start.hour,
            start.minute,
            zone,
        );
        if (options.from != null && instant + minutes * 60000 < options.from)
            continue;
        out.push(make(instant, date));
    }
    return out;
}

/**
 * The occurrence to show a member now: the one in progress or next up; if the series is over, its last one.
 */
export function currentOccurrence(
    session: RepeatingSession,
    now: number = Date.now(),
): Occurrence | null {
    const all = sessionOccurrences(session, { horizon: now + 800 * DAY });
    if (!all.length) return null;
    return (
        all.find((occurrence) => occurrence.end.getTime() >= now) ??
        all[all.length - 1]
    );
}

/** "Every week", "Every 2 weeks until 30 June 2027", "Every month (first Tuesday), 8 times". */
export function describeRepeat(session: RepeatingSession): string {
    const repeat = session?.repeat;
    if (!repeat?.every) return "";
    const step = Math.max(1, Math.floor(Number(repeat.interval)) || 1);
    let text = step === 1 ? `Every ${repeat.every}` : `Every ${step} ${repeat.every}s`;
    if (repeat.every === "month" && repeat.by === "weekday" && session.startsAt) {
        const zone = validZone(session.timezone) ? session.timezone! : "UTC";
        const c = clock(new Date(session.startsAt).getTime(), zone);
        const name = new Date(Date.UTC(c.year, c.month - 1, c.day)).toLocaleDateString("en-AU", { weekday: "long", timeZone: "UTC" });
        text += ` (${["first", "second", "third", "fourth", "fifth"][Math.ceil(c.day / 7) - 1]} ${name})`;
    }
    if (/^\d{4}-\d\d-\d\d$/.test(repeat.until ?? "")) {
        text += ` until ${new Date(`${repeat.until}T00:00:00Z`).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}`;
    } else if (Number(repeat.count) > 0) {
        text += `, ${repeat.count} times`;
    }
    return text;
}
