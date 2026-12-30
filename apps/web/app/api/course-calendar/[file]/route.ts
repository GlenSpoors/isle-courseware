import { NextRequest } from "next/server";
import DomainModel, { Domain } from "@models/Domain";
import CourseModel from "@models/Course";
import { buildIcs, collectEvents } from "@/lib/calendar";

/**
 * GET /api/course-calendar/<courseId>.ics: the public calendar of one product's live sessions, for anyone to
 * subscribe to without signing in (a product page can offer it). It exists only when the owner turned on
 * "Public calendar" for a published, publicly listed product, and it carries titles and times only: never join
 * links, notes (a passcode may be in them), activity due dates or people.
 */
export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ file: string }> },
) {
    const { file } = await params;
    const courseId = file.replace(/\.ics$/i, "");
    const domain = await DomainModel.findOne<Domain>({
        name: req.headers.get("domain"),
    });
    if (!domain || !courseId) {
        return new Response("Not found", { status: 404 });
    }
    const course: any = await (CourseModel as any)
        .findOne({ domain: domain._id, courseId })
        .lean();
    if (
        !course ||
        !course.published ||
        String(course.privacy).toLowerCase() !== "public" ||
        course.details?.publicCalendar !== true
    ) {
        return new Response("Not found", { status: 404 });
    }

    const host =
        req.headers.get("x-forwarded-host") ||
        req.headers.get("host") ||
        "localhost";
    const proto = req.headers.get("x-forwarded-proto") || "https";
    const events = await collectEvents({
        domain: domain._id,
        courseIds: [courseId],
        siteUrl: `${proto}://${host}`,
        publicFeed: true,
    });
    const body = buildIcs(events, {
        name: `${course.title} live sessions`,
        host,
    });
    return new Response(body, {
        headers: {
            "Content-Type": "text/calendar; charset=utf-8",
            "Cache-Control": "public, max-age=300",
            "Content-Disposition": 'inline; filename="sessions.ics"',
        },
    });
}
