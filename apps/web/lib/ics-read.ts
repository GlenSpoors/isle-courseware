/**
 * Reads the events out of a calendar file (.ics), for the calendars a site shows beside its own. Understands what calendars in use
 * write: times in UTC, in a named zone or without one, whole days, an end or a length, cancelled events, and the usual repeats
 * (daily, weekly on days, monthly, yearly, with an interval, an end or a count, and days left out). A repeat it does not understand
 * is shown once. Nothing in the file is run or drawn as HTML.
 */
import { wallToUtc } from "@/lib/site-events";

export interface OutsideEvent {
    uid: string;
    title: string;
    start: Date;
    end: Date;
    url: string;
    where: string;
    description: string;
}

const DAY = 24 * 3600e3;
const MAX_EVENTS = 1000;
const MAX_TIMES = 200;
/** Reading holds everything else up, so a file made to be slow is read for this long and no longer. */
const LONGEST_MS = 2000;
const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

const plain = (v: string, max: number) =>
    v.replace(/\\([nN,;\\])/g, (_, c) => (c === "n" || c === "N" ? "\n" : c)).trim().slice(0, max);

type Line = { value: string; with: Record<string, string> };

/** The first line of each name in one event. */
function linesOf(block: string[]) {
    const out: Record<string, Line[]> = {};
    for (const line of block) {
        const m = /^([A-Za-z0-9-]+)((?:;(?:"[^"]*"|[^":])*)?):(.*)$/.exec(line);
        if (!m) continue;
        const params: Record<string, string> = {};
        for (const p of m[2].match(/;[^;="]+=(?:"[^"]*"|[^;]*)/g) || []) {
            const at = p.indexOf("=");
            params[p.slice(1, at).toUpperCase()] = p.slice(at + 1).replace(/^"|"$/g, "");
        }
        (out[m[1].toUpperCase()] ??= []).push({ value: m[3], with: params });
    }
    return out;
}

type Wall = { wall: string; zone: string; day: boolean };
/** A date line as a clock time in a zone: "YYYY-MM-DDTHH:mm", or "YYYY-MM-DD" for a whole day. */
function wallOf(value: string, zone: string): Wall | null {
    const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(?:\d\d)?(Z)?)?$/.exec(value.trim());
    if (!m) return null;
    const date = `${m[1]}-${m[2]}-${m[3]}`;
    return m[4] ? { wall: `${date}T${m[4]}:${m[5]}`, zone: m[6] ? "UTC" : zone, day: false } : { wall: date, zone, day: true };
}
const momentOf = (w: Wall) => wallToUtc(w.wall, w.zone);

function lengthOf(value: string): number {
    const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value.trim());
    return m ? ((+(m[1] || 0) * 7 + +(m[2] || 0)) * 86400 + +(m[3] || 0) * 3600 + +(m[4] || 0) * 60 + +(m[5] || 0)) * 1000 : 0;
}

/** The clock times an event repeats at, the first included, from `from` to `to`. Null: this repeat is not understood. */
function repeats(first: Wall, rule: string, from: Date, to: Date): string[] | null {
    const r = Object.fromEntries(rule.toUpperCase().split(";").map((p) => p.split("=")));
    const step = Math.max(1, Math.min(1000, +(r.INTERVAL || 1) || 1));
    if (Object.keys(r).some((k) => !["FREQ", "INTERVAL", "COUNT", "UNTIL", "BYDAY", "WKST"].includes(k))) return null;
    if (!["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(r.FREQ) || (r.BYDAY && r.FREQ !== "WEEKLY")) return null;
    const count = r.COUNT ? +r.COUNT : Infinity;
    const until = r.UNTIL ? wallOf(r.UNTIL, first.zone) : null;
    const last = until ? new Date(momentOf(until).getTime() + (until.day ? DAY - 1 : 0)) : to;
    const [y, m, d] = first.wall.slice(0, 10).split("-").map(Number);
    const base = Date.UTC(y, m - 1, d);
    const clock = first.wall.slice(10);
    const days = r.BYDAY ? r.BYDAY.split(",").map((x: string) => DAYS.indexOf(x)) : null;
    if (days?.some((x: number) => x < 0)) return null;
    const weekStart = r.WKST === "SU" ? 0 : 1;
    const sinceWeek = (t: number) => (new Date(t).getUTCDay() - weekStart + 7) % 7;
    const week = base - sinceWeek(base) * DAY;
    const out: string[] = [];
    // Long before the days asked for, a repeat is only counted (a time zone moves a time by less than two days).
    const early = Math.min(from.getTime(), last.getTime()) - 2 * DAY;
    // Every day or week alike: those are counted at once.
    const every = r.FREQ === "DAILY" || (r.FREQ === "WEEKLY" && !days) ? step * DAY * (r.FREQ === "WEEKLY" ? 7 : 1) : 0;
    const skipped = every ? Math.max(0, Math.floor((early - base) / every)) : 0;
    let seen = skipped;
    for (let i = skipped; i < skipped + 20000 && out.length < MAX_TIMES && seen < count; i++) {
        let t: number;
        if (r.FREQ === "MONTHLY" || r.FREQ === "YEARLY") {
            const months = i * step * (r.FREQ === "YEARLY" ? 12 : 1);
            t = Date.UTC(y, m - 1 + months, d);
            // The 31st in a short month, or 29 February: skipped, as calendars do.
            if (new Date(t).getUTCDate() !== d) continue;
        } else if (r.FREQ === "WEEKLY" && days) {
            t = base + i * DAY;
            if (!days.includes(new Date(t).getUTCDay()) || Math.round((t - sinceWeek(t) * DAY - week) / (7 * DAY)) % step) continue;
        } else t = base + i * every;
        if (t < early) {
            seen++;
            continue;
        }
        const wall = new Date(t).toISOString().slice(0, 10) + clock;
        const at = wallToUtc(wall, first.zone);
        if (at > last || at > to) break;
        seen++;
        if (at >= from) out.push(wall);
    }
    return out;
}

/** The events of a calendar file between two moments. `key` keeps two calendars' events apart. */
export function readIcs(text: string, key: string, from: Date, to: Date): OutsideEvent[] {
    if (!/^\uFEFF?BEGIN:VCALENDAR/i.test(text.trimStart())) throw new Error("That is not a calendar (.ics) file.");
    const lines = text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
    const zoneLine = lines.find((l) => /^X-WR-TIMEZONE:/i.test(l));
    const zoneOf = (l?: Line) => l?.with.TZID || (zoneLine ? zoneLine.slice(15).trim() : "UTC");
    const blocks: string[][] = [];
    let block: string[] | null = null;
    let depth = 0;
    for (const line of lines) {
        if (/^BEGIN:VEVENT$/i.test(line.trim())) { block = []; depth = 0; }
        else if (!block) continue;
        else if (/^END:VEVENT$/i.test(line.trim())) { blocks.push(block); block = null; if (blocks.length >= MAX_EVENTS) break; }
        // An alarm inside an event has lines of the same names.
        else if (/^BEGIN:/i.test(line)) depth++;
        else if (/^END:/i.test(line)) depth--;
        else if (!depth) block.push(line);
    }
    const events = blocks.map(linesOf);
    // One date of a repeating event that was moved or changed: the changed one stands in for it.
    const changed = new Set<string>();
    for (const e of events) {
        const at = e["RECURRENCE-ID"]?.[0] && wallOf(e["RECURRENCE-ID"][0].value, zoneOf(e["RECURRENCE-ID"][0]));
        if (at) changed.add(`${e.UID?.[0]?.value}|${momentOf(at).getTime()}`);
    }
    const out: OutsideEvent[] = [];
    const stop = Date.now() + LONGEST_MS;
    events.forEach((e, n) => {
        if (out.length >= MAX_EVENTS || Date.now() > stop) return;
        const first = e.DTSTART?.[0] && wallOf(e.DTSTART[0].value, zoneOf(e.DTSTART[0]));
        const title = plain(e.SUMMARY?.[0]?.value || "", 200);
        if (!first || !title || /^cancelled$/i.test(e.STATUS?.[0]?.value || "")) return;
        const start = momentOf(first);
        if (Number.isNaN(start.getTime())) return;
        const endAt = e.DTEND?.[0] && wallOf(e.DTEND[0].value, zoneOf(e.DTEND[0]));
        let length = endAt ? momentOf(endAt).getTime() - start.getTime() : lengthOf(e.DURATION?.[0]?.value || "");
        if (!(length > 0)) length = first.day ? DAY : 3600e3;
        const uid = plain(e.UID?.[0]?.value || `${title}-${n}`, 200);
        const link = plain(e.URL?.[0]?.value || "", 500);
        const early = new Date(from.getTime() - length);
        const rule = e["RECURRENCE-ID"] ? "" : e.RRULE?.[0]?.value || "";
        const times = (rule && repeats(first, rule, early, to)) || [first.wall];
        const leftOut = new Set(
            (e.EXDATE || []).slice(0, 500).flatMap((l) => l.value.split(",").slice(0, 500).map((v) => wallOf(v, zoneOf(l)))).filter(Boolean).map((w) => momentOf(w!).getTime()),
        );
        for (const wall of times) {
            const at = wallToUtc(wall, first.zone);
            const end = new Date(at.getTime() + length);
            if (end <= from || at > to || leftOut.has(at.getTime()) || (rule && changed.has(`${uid}|${at.getTime()}`))) continue;
            out.push({
                uid: `${key}-${`${uid}${times.length > 1 || e["RECURRENCE-ID"] ? "-" + at.getTime() : ""}`.replace(/[^\w-]/g, "").slice(0, 120)}`,
                title,
                start: at,
                end,
                url: /^https?:\/\/[^\s<>"]+$/i.test(link) ? link : "",
                where: plain(e.LOCATION?.[0]?.value || "", 300),
                description: plain(e.DESCRIPTION?.[0]?.value || "", 2000),
            });
            if (out.length >= MAX_EVENTS) return;
        }
    });
    return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}
