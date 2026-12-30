import { NextRequest } from "next/server";
import DomainModel, { Domain } from "@models/Domain";
import UserModel from "@models/User";
import { buildIcs, calendarCourseIds, collectEvents } from "@/lib/calendar";
import { myEvents, siteName } from "@/lib/my-events";

/**
 * GET: a person's calendar feed (.ics) for Google, Apple or Outlook Calendar to
 * subscribe to. Calendar apps cannot sign in, so the secret in the address is the
 * key: anyone with the address can read the person's events, and a new address
 * (Calendar page -> Make a new link) switches the old one off.
 */
export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ token: string }> },
) {
    const { token: raw } = await params;
    const token = raw.replace(/\.ics$/i, "");
    // A real token is long; refuse anything else before touching the database.
    if (token.length < 20) {
        return new Response("Not found", { status: 404 });
    }
    const domain = await DomainModel.findOne<Domain>({
        name: req.headers.get("domain"),
    });
    if (!domain) {
        return new Response("Not found", { status: 404 });
    }
    const user: any = await UserModel.findOne({
        domain: domain._id,
        calendarToken: token,
        active: true,
    });
    if (!user) {
        return new Response("Not found", { status: 404 });
    }

    const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "localhost";
    const proto = req.headers.get("x-forwarded-proto") || "https";
    const siteUrl = `${proto}://${host}`;
    const onlyCourse = req.nextUrl.searchParams.get("course") || undefined;
    const events = await collectEvents({
        domain: domain._id,
        courseIds: await calendarCourseIds(domain._id as any, user),
        siteUrl,
        onlyCourse,
    });
    // The whole calendar also has the site's events, as in My Calendar (a course's own feed does not).
    if (!onlyCourse) {
        const since = Date.now() - 24 * 60 * 60 * 1000;
        events.push(...(await myEvents(domain._id as any, user, siteName(domain))).filter((e) => e.end.getTime() > since));
        events.sort((a, b) => a.start.getTime() - b.start.getTime());
    }
    const body = buildIcs(events, {
        name: `${(domain as any).settings?.title || domain.name} calendar`,
        host,
    });
    return new Response(body, {
        headers: {
            "Content-Type": "text/calendar; charset=utf-8",
            "Cache-Control": "private, max-age=300",
            "Content-Disposition": 'inline; filename="calendar.ics"',
        },
    });
}
