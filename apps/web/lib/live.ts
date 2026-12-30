import type { LiveRepeat } from "@/lib/live-repeat";

export interface LiveContent {
    // link: a join link (Zoom, Meet, Teams, anything); jitsi: a Jitsi room shown inside the lesson.
    mode: "link" | "jitsi";
    // ISO date-time in UTC.
    startsAt?: string;
    durationMinutes?: number;
    // Where the session is held, e.g. "Australia/Perth": repeats keep this clock time.
    timezone?: string;
    // Repeats every day/week/month/year (see live-repeat.ts), and dates that don't happen ("YYYY-MM-DD").
    repeat?: LiveRepeat | null;
    skip?: string[];
    // Join link (mode link).
    joinUrl?: string;
    // Recording, added afterwards.
    recordingUrl?: string;
    // Plain text shown with the session (agenda, passcode…).
    notes?: string;
}

const webAddress = (value: unknown) => {
    const url = String(value ?? "").trim();
    // Only web addresses: no javascript: or data: links.
    return /^https?:\/\//i.test(url) ? url.slice(0, 2000) : "";
};

const validZone = (zone: unknown) => {
    if (typeof zone !== "string" || !zone) return false;
    try {
        new Intl.DateTimeFormat("en-US", { timeZone: zone });
        return true;
    } catch {
        return false;
    }
};

/** A repeat that is safe to store, or none. */
function cleanRepeat(value: any): LiveRepeat | null {
    if (!value || !["day", "week", "month", "year"].includes(value.every)) {
        return null;
    }
    const repeat: LiveRepeat = {
        every: value.every,
        interval: Math.min(99, Math.max(1, Math.floor(Number(value.interval)) || 1)),
    };
    if (value.every === "month" && value.by === "weekday") repeat.by = "weekday";
    if (/^\d{4}-\d\d-\d\d$/.test(value.until ?? "")) repeat.until = value.until;
    else if (Number(value.count) > 0) {
        repeat.count = Math.min(500, Math.floor(Number(value.count)));
    }
    return repeat;
}

/** Cleans live session content before it is saved. */
export function sanitizeLiveContent(contentJson: string): LiveContent {
    const parsed = contentJson ? JSON.parse(contentJson) : {};
    const start = parsed?.startsAt ? new Date(parsed.startsAt) : null;
    const minutes = Number(parsed?.durationMinutes);
    return {
        mode: parsed?.mode === "jitsi" ? "jitsi" : "link",
        startsAt:
            start && !Number.isNaN(start.getTime())
                ? start.toISOString()
                : undefined,
        durationMinutes:
            Number.isFinite(minutes) && minutes >= 5 && minutes <= 1440
                ? Math.round(minutes)
                : 60,
        timezone: validZone(parsed?.timezone) ? parsed.timezone : undefined,
        repeat: cleanRepeat(parsed?.repeat),
        skip: Array.isArray(parsed?.skip)
            ? parsed.skip
                  .map((x: unknown) => String(x))
                  .filter((x: string) => /^\d{4}-\d\d-\d\d$/.test(x))
                  .slice(0, 400)
            : undefined,
        joinUrl: webAddress(parsed?.joinUrl),
        recordingUrl: webAddress(parsed?.recordingUrl),
        notes: String(parsed?.notes ?? "").slice(0, 5000),
    };
}
