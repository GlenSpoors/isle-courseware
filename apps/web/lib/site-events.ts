import SiteEventModel from "@/models/SiteEvent";
import mongoose from "mongoose";
import { dataName } from "@courselit/common-logic";

const clocks = new Map<string, Intl.DateTimeFormat>();
/** Reads a moment as the date and time in a zone (UTC when there is no such zone). Making one is slow, so they are kept. */
function clockIn(zone: string): Intl.DateTimeFormat {
    const had = clocks.get(zone);
    if (had) return had;
    const make = (timeZone: string) =>
        new Intl.DateTimeFormat("en-US", {
            timeZone,
            hourCycle: "h23",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
        });
    let clock: Intl.DateTimeFormat;
    try {
        clock = make(zone);
    } catch {
        clock = make("UTC");
    }
    if (clocks.size > 500) clocks.clear();
    clocks.set(zone, clock);
    return clock;
}

/** The UTC moment for a wall-clock time ("YYYY-MM-DDTHH:mm") in an IANA time zone. */
export function wallToUtc(local: string, tz: string): Date {
    const m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?/.exec(local);
    if (!m) return new Date(NaN);
    const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0));
    const clock = clockIn(tz || "UTC");
    const offsetAt = (t: number) => {
        const parts: Record<string, string> = {};
        clock
            .formatToParts(new Date(t))
            .forEach((p) => (parts[p.type] = p.value));
        const wall = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
        return wall - t;
    };
    let t = asUtc - offsetAt(asUtc);
    t = asUtc - offsetAt(t);
    return new Date(t);
}

const STATUSES = ["published", "draft", "cancelled"];
const VISIBILITY = ["public", "invited", "personal"];

/** Email addresses from a list or from text (commas, spaces or new lines), lower case, each once. */
export function cleanInvites(raw: any): string[] {
    const list = Array.isArray(raw) ? raw : String(raw ?? "").split(/[\s,;]+/);
    const out = new Set<string>();
    for (const item of list) {
        const email = String(item ?? "").trim().toLowerCase().slice(0, 200);
        if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) out.add(email);
    }
    return Array.from(out).slice(0, 500);
}

/** What may be saved from the form: plain text only, trimmed and limited. Throws when the title or start is missing. */
export function cleanEvent(input: any) {
    const text = (v: any, n: number) => String(v ?? "").trim().slice(0, n);
    const allDay = !!input.allDay;
    const day = (v: any) => text(v, 10);
    const start = allDay ? day(input.start) : text(input.start, 16);
    const end = allDay ? day(input.end) : text(input.end, 16);
    if (!text(input.title, 200)) throw new Error("An event needs a title.");
    if (!/^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$/.test(start)) throw new Error("An event needs a start date.");
    if (end && !/^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$/.test(end)) throw new Error("The end is not a date.");
    if (end && end < start) throw new Error("The event ends before it starts.");
    const link = text(input.link, 500);
    if (link && !/^https?:\/\//i.test(link)) throw new Error("The link must start with http:// or https://");
    return {
        title: text(input.title, 200),
        start,
        end,
        allDay,
        tz: text(input.tz, 60) || "UTC",
        place: text(input.place, 300),
        link,
        description: text(input.description, 5000),
        region: text(input.region, 60),
        disciplines: (Array.isArray(input.disciplines) ? input.disciplines : []).map((d: any) => text(d, 60)).filter(Boolean).slice(0, 20),
        status: STATUSES.includes(input.status) ? input.status : "published",
        visibility: (VISIBILITY.includes(input.visibility) ? input.visibility : "public") as "public" | "invited" | "personal",
        invites: input.visibility === "invited" ? cleanInvites(input.invites) : [],
    };
}

/** Only events for everyone: older events have no visibility and are public. */
const PUBLIC = { visibility: { $nin: ["invited", "personal"] } };

/** Events visitors may see: published ones, and cancelled ones (shown struck through; calendars are told). */
export async function publicEvents(domain: mongoose.Types.ObjectId) {
    const rows: any[] = await (SiteEventModel as any)
        .find({ domain, status: { $in: ["published", "cancelled"] }, ...PUBLIC })
        .sort({ start: 1 })
        .lean();
    return rows;
}

export const presentEvent = (e: any) => ({
    id: e.eventId,
    uid: `${dataName()}-${e.eventId}`,
    title: e.title,
    start: e.start,
    end: e.end || "",
    allDay: !!e.allDay,
    tz: e.tz,
    place: e.place || "",
    link: e.link || "",
    description: e.description || "",
    region: e.region || "",
    disciplines: e.disciplines || [],
    status: e.status,
});

/** For the people who may edit the event: also who sees it. Never in the public feed. */
export const presentOwnEvent = (e: any) => ({
    ...presentEvent(e),
    visibility: e.visibility || "public",
    invites: e.visibility === "invited" ? e.invites || [] : [],
    mine: false,
});

/**
 * The site's events one signed-in person may see in their calendar: published events for everyone, invitation-only events
 * they are invited to (or made), and their own personal events.
 */
export async function eventsFor(domain: mongoose.Types.ObjectId, user: { userId: string; email?: string }) {
    const email = String(user.email || "").toLowerCase();
    const rows: any[] = await (SiteEventModel as any)
        .find({
            domain,
            status: "published",
            $or: [
                PUBLIC,
                { visibility: "invited", $or: [{ invites: email }, { ownerId: user.userId }] },
                { visibility: "personal", ownerId: user.userId },
            ],
        })
        .sort({ start: 1 })
        .lean();
    return rows;
}

/** How an event of this site is labelled in a calendar: the site's name, and who sees it when not everyone. */
export function eventLabel(e: any, siteName: string): string {
    if (e.visibility === "personal") return `${siteName} · only you`;
    if (e.visibility === "invited") return `${siteName} · by invitation`;
    return siteName;
}

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/[,;]/g, "\\$&");
const stampUtc = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const fold = (line: string) => {
    const out: string[] = [];
    let cur = "";
    let size = 0;
    for (const ch of line) {
        const w = Buffer.byteLength(ch, "utf8");
        const limit = out.length === 0 ? 75 : 74;
        if (size + w > limit) {
            out.push(cur);
            cur = "";
            size = 0;
        }
        cur += ch;
        size += w;
    }
    out.push(cur);
    return out.join("\r\n ");
};
const nextDay = (d: string) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + 1)).toISOString().slice(0, 10).replace(/-/g, "");

/** An .ics of the public events, for calendar apps to subscribe to. */
export function eventsIcs(events: any[], name: string, host: string): string {
    const lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Isle Courseware//Events//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        `X-WR-CALNAME:${esc(name)}`,
        "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
        "X-PUBLISHED-TTL:PT1H",
    ];
    for (const e of events) {
        lines.push("BEGIN:VEVENT", `UID:${dataName()}-${e.eventId}@${host}`, `DTSTAMP:${stampUtc(new Date())}`);
        if (e.allDay) {
            lines.push(`DTSTART;VALUE=DATE:${e.start.slice(0, 10).replace(/-/g, "")}`, `DTEND;VALUE=DATE:${nextDay((e.end || e.start).slice(0, 10))}`);
        } else {
            const s = wallToUtc(e.start, e.tz);
            const en = e.end ? wallToUtc(e.end, e.tz) : new Date(s.getTime() + 60 * 60000);
            lines.push(`DTSTART:${stampUtc(s)}`, `DTEND:${stampUtc(en)}`);
        }
        lines.push(`SUMMARY:${esc(e.title)}`);
        if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`);
        if (e.place) lines.push(`LOCATION:${esc(e.place)}`);
        if (e.link) lines.push(`URL:${e.link}`);
        if (e.status === "cancelled") lines.push("STATUS:CANCELLED");
        lines.push("END:VEVENT");
    }
    lines.push("END:VCALENDAR");
    return lines.map(fold).join("\r\n") + "\r\n";
}
