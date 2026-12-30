import mongoose from "mongoose";
import { dataName } from "@courselit/common-logic";
import type { CalendarEvent } from "@/lib/calendar";
import { outsideEvents } from "@/lib/connections";
import { eventLabel, eventsFor, wallToUtc } from "@/lib/site-events";

/** The name this site's events carry in a calendar: EVENTS_NAME, else the site's title. */
export const siteName = (domain: any): string =>
    String(process.env.EVENTS_NAME || domain?.settings?.title || domain?.name || "This site").trim();

/**
 * The events a signed-in person sees beside their courses, in My Calendar and in their calendar feed: this site's events
 * (for everyone, by invitation, their own) and the outside calendars of the Connections page. Each says where it is from (`courseTitle`, the
 * label shown in the calendar), e.g. "Members area" or "Members area · by invitation".
 */
export async function myEvents(
    domain: mongoose.Types.ObjectId,
    user: { userId: string; email?: string },
    siteName: string,
): Promise<CalendarEvent[]> {
    const own = (await eventsFor(domain, user)).map((e: any): CalendarEvent => {
        const start = wallToUtc(e.start, e.tz);
        const end = e.end
            ? new Date(wallToUtc(e.end, e.tz).getTime() + (e.allDay ? 24 * 3600000 : 0))
            : new Date(start.getTime() + (e.allDay ? 24 : 1) * 3600000);
        return {
            uid: `${dataName()}-${e.eventId}`,
            kind: "event",
            title: e.title,
            courseId: "",
            courseTitle: eventLabel(e, siteName),
            start,
            end: end > start ? end : new Date(start.getTime() + 3600000),
            url: e.link || "",
            where: e.place || undefined,
            description: e.description || undefined,
        };
    });
    const outside = (await outsideEvents(domain)).map((e): CalendarEvent => ({
        uid: e.uid,
        kind: "event",
        title: e.title,
        courseId: "",
        courseTitle: e.from,
        start: e.start,
        end: e.end,
        url: e.url,
        where: e.where || undefined,
        description: e.description || undefined,
    }));
    return own.concat(outside);
}
