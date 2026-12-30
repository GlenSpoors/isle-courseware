/** The Connections page: outside calendars shown in My calendar, and extra links in the menus. */
import mongoose from "mongoose";
import { createHash } from "node:crypto";
import { UIConstants } from "@courselit/common-models";
import { checkPermission } from "@courselit/utils";
import ConnectionModel, { MenuLink, OutsideCalendar } from "@/models/Connection";
import { OutsideEvent, readIcs } from "@/lib/ics-read";
import { safeHref } from "@/lib/menu-file";
import { readOutside } from "@/lib/outside-fetch";
import { cleanInvites } from "@/lib/site-events";
import { error } from "@/services/logger";

const MAX_CALENDARS = 5;
const MAX_LINKS = 20;
const MAX_ICS = 2_000_000;
const TTL = 5 * 60e3;

const words = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);
const rows = (v: unknown, max: number): any[] => (Array.isArray(v) ? v : []).filter((r) => r && typeof r === "object").slice(0, max);

/** What may be saved, or an Error saying what is wrong with it. Empty rows are left out. */
export function cleanConnections(input: any): { calendars: OutsideCalendar[]; links: MenuLink[] } {
    const calendars = rows(input?.calendars, MAX_CALENDARS)
        .map((c) => ({ name: words(c.name, 60), url: words(c.url, 600).replace(/^webcal:/i, "https:") }))
        .filter((c) => c.name || c.url);
    for (const c of calendars) {
        if (!c.name) throw new Error("Give each calendar a name.");
        if (!(process.env.OUTSIDE_FETCH_PRIVATE === "on" ? /^https?:\/\/[^\s<>"\\]+$/i : /^https:\/\/[^\s<>"\\]+$/i).test(c.url)) throw new Error(`The address of “${c.name}” must start with https://`);
    }
    const links = rows(input?.links, MAX_LINKS)
        .map((l): MenuLink => {
            const who = ["signedin", "managers", "people"].includes(l.who) ? l.who : "signedin";
            return { label: words(l.label, 40), url: words(l.url, 600), who, people: who === "people" ? cleanInvites(l.people) : [] };
        })
        .filter((l) => l.label || l.url);
    for (const l of links) {
        if (!l.label) throw new Error("Give each link some words to show.");
        // A web address, or a place on this site; never a script address.
        if (!safeHref(l.url) || /^(mailto|tel):/i.test(l.url)) throw new Error(`The address of “${l.label}” must start with https:// or /`);
        if (l.who === "people" && !l.people.length) throw new Error(`Say who sees “${l.label}”: their email addresses.`);
    }
    return { calendars, links };
}

export async function connectionsOf(domain: mongoose.Types.ObjectId): Promise<{ calendars: OutsideCalendar[]; links: MenuLink[] }> {
    const c: any = await ConnectionModel.findOne({ domain }).lean();
    return { calendars: c?.calendars || [], links: c?.links || [] };
}

export async function saveConnections(domain: mongoose.Types.ObjectId, input: unknown) {
    const clean = cleanConnections(input);
    await ConnectionModel.updateOne({ domain }, { $set: clean }, { upsert: true });
    return clean;
}

/** The links one signed-in person sees. The addresses of the people named on a link are never sent to anyone else. */
export async function linksFor(domain: mongoose.Types.ObjectId, user: { email?: string; permissions?: string[] }) {
    const { permissions } = UIConstants;
    const manages = checkPermission(user.permissions || [], [permissions.manageSite]);
    const email = String(user.email || "").toLowerCase();
    return (await connectionsOf(domain)).links
        .filter((l) => l.who === "signedin" || (l.who === "managers" ? manages : l.people.includes(email)))
        .map(({ label, url }) => ({ label, url }));
}

const kept = new Map<string, { at: number; events: OutsideEvent[] }>();

/** Reads one calendar, from a month ago to a year ahead. Throws when it cannot. */
export async function readCalendar(url: string): Promise<OutsideEvent[]> {
    const now = Date.now();
    const text = await readOutside(url, MAX_ICS, 5000, "text/calendar, */*;q=0.5");
    return readIcs(text, "out-" + createHash("sha256").update(url).digest("hex").slice(0, 10), new Date(now - 31 * 86400e3), new Date(now + 366 * 86400e3));
}

/**
 * The events of the site's outside calendars, each with its calendar's name. Nothing about the person looking is sent. Kept for five
 * minutes; a calendar that cannot be read shows what it last had, and is asked again after a minute.
 */
export async function outsideEvents(domain: mongoose.Types.ObjectId): Promise<(OutsideEvent & { from: string })[]> {
    const { calendars } = await connectionsOf(domain);
    const all = await Promise.all(
        calendars.map(async (c) => {
            const had = kept.get(c.url);
            if (had && Date.now() - had.at < TTL) return had.events.map((e) => ({ ...e, from: c.name }));
            let events = had?.events || [];
            let at = Date.now();
            try {
                events = await readCalendar(c.url);
            } catch (e: any) {
                at -= TTL - 60e3;
                error(`An outside calendar could not be read: ${e.message}`, { name: c.name });
            }
            if (kept.size > 200) kept.clear();
            kept.set(c.url, { at, events });
            return events.map((e) => ({ ...e, from: c.name }));
        }),
    );
    return all.flat();
}
