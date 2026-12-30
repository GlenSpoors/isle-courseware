import { NextRequest } from "next/server";
import { eventsIcs, presentEvent, publicEvents } from "@/lib/site-events";
import { siteName } from "@/lib/my-events";
import { siteOf } from "@/lib/who";

/** GET /api/public/events, or ?format=ics to subscribe to: published and cancelled events for everyone, public details only. */
export async function GET(req: NextRequest) {
    const headers = { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=300" };
    const domain = await siteOf(req);
    if (!domain) return Response.json({ message: "Not found" }, { status: 404, headers: { "Access-Control-Allow-Origin": "*" } });
    const rows = await publicEvents(domain._id);
    if (req.nextUrl.searchParams.get("format") !== "ics") {
        return Response.json({ source: siteName(domain), events: rows.map(presentEvent) }, { headers });
    }
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "localhost";
    return new Response(eventsIcs(rows, `${domain.settings?.title || domain.name} events`, host), {
        headers: { ...headers, "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="events.ics"' },
    });
}
