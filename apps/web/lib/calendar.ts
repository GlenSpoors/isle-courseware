import CourseModel from "@models/Course";
import LessonModel from "@models/Lesson";
import mongoose from "mongoose";
import { sessionOccurrences } from "@/lib/live-repeat";

export interface CalendarEvent {
    uid: string;
    // "event": one of the site's own events (lib/my-events.ts); courseTitle then says where it is from.
    kind: "live" | "due" | "event";
    title: string;
    courseId: string;
    courseTitle: string;
    start: Date;
    end: Date;
    // Where to open it on this site.
    url: string;
    // A join link, if there is one.
    where?: string;
    description?: string;
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * The events in the courses a person is in: live sessions (their start and length)
 * and activity due dates. Live ones that ended more than a day ago, and anything
 * more than a year away, are left out.
 */
export async function collectEvents({
    domain,
    courseIds,
    siteUrl,
    onlyCourse,
    publicFeed = false,
    since,
}: {
    domain: mongoose.Types.ObjectId;
    courseIds: string[];
    siteUrl: string;
    onlyCourse?: string;
    // For a course's public feed: live sessions only, without join links or notes.
    publicFeed?: boolean;
    // How far back to look (the month view shows the days already gone); by default, yesterday.
    since?: number;
}): Promise<CalendarEvent[]> {
    const ids = onlyCourse
        ? courseIds.filter((id) => id === onlyCourse)
        : courseIds;
    if (!ids.length) return [];

    const courses: any[] = await (CourseModel as any)
        .find({ domain, courseId: { $in: ids }, published: true })
        .lean();
    const byId = new Map(courses.map((course) => [course.courseId, course]));
    const lessons: any[] = await (LessonModel as any)
        .find({
            domain,
            courseId: { $in: Array.from(byId.keys()) },
            published: true,
            $or: [
                { type: "live", "content.startsAt": { $exists: true } },
                ...(publicFeed
                    ? []
                    : [{ type: "activity", "activity.dueDate": { $exists: true } }]),
            ],
        })
        .lean();

    const now = Date.now();
    const earliest = since ?? now - DAY;
    const events: CalendarEvent[] = [];
    for (const lesson of lessons) {
        const course = byId.get(lesson.courseId);
        if (!course) continue;
        // A part is opened through its session.
        const target = lesson.parentLessonId || lesson.lessonId;
        const url = `${siteUrl}/course/${course.slug}/${course.courseId}/${target}`;
        if (lesson.type === "live") {
            // One entry per date for a repeating session (each keeps its clock time across daylight saving).
            const occurrences = sessionOccurrences(
                { ...lesson.content, durationMinutes: Number(lesson.content?.durationMinutes) || 60 },
                { from: earliest, horizon: now + 365 * DAY },
            );
            for (const occurrence of occurrences) {
                events.push({
                    uid: lesson.content?.repeat
                        ? `${lesson.lessonId}-live-${occurrence.date}`
                        : `${lesson.lessonId}-live`,
                    kind: "live",
                    title: lesson.title,
                    courseId: course.courseId,
                    courseTitle: course.title,
                    start: occurrence.start,
                    end: occurrence.end,
                    url,
                    // A public feed never carries the join link or notes (a passcode may be in them).
                    where: publicFeed
                        ? undefined
                        : lesson.content?.mode === "link"
                          ? lesson.content?.joinUrl || undefined
                          : url,
                    description: publicFeed
                        ? undefined
                        : lesson.content?.notes || undefined,
                });
            }
        } else if (lesson.type === "activity") {
            const start = new Date(lesson.activity?.dueDate);
            if (Number.isNaN(start.getTime())) continue;
            if (start.getTime() < earliest || start.getTime() > now + 365 * DAY) continue;
            events.push({
                uid: `${lesson.lessonId}-due`,
                kind: "due",
                title: `Due: ${lesson.title}`,
                courseId: course.courseId,
                courseTitle: course.title,
                start,
                end: new Date(start.getTime() + 15 * 60000),
                url,
            });
        }
    }
    return events.sort((a, b) => a.start.getTime() - b.start.getTime());
}

const stamp = (date: Date) =>
    date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

const escapeText = (value: string) =>
    value
        .replace(/\\/g, "\\\\")
        .replace(/\r?\n/g, "\\n")
        .replace(/[,;]/g, "\\$&");

/** Lines longer than 75 bytes continue on the next line, which starts with a space. */
function fold(line: string): string {
    const bytes = Buffer.from(line, "utf8");
    if (bytes.length <= 75) return line;
    const parts: string[] = [];
    let current = "";
    let size = 0;
    for (const char of line) {
        const width = Buffer.byteLength(char, "utf8");
        const limit = parts.length === 0 ? 75 : 74;
        if (size + width > limit) {
            parts.push(current);
            current = "";
            size = 0;
        }
        current += char;
        size += width;
    }
    parts.push(current);
    return parts.join("\r\n ");
}

/** An iCalendar (.ics) file with the events, for a calendar app to subscribe to. */
export function buildIcs(
    events: CalendarEvent[],
    {
        name,
        host,
    }: {
        name: string;
        host: string;
    },
): string {
    const lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Isle Courseware//Calendar//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        `X-WR-CALNAME:${escapeText(name)}`,
        // Ask calendar apps to look again about every hour.
        "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
        "X-PUBLISHED-TTL:PT1H",
    ];
    for (const event of events) {
        lines.push(
            "BEGIN:VEVENT",
            `UID:${event.uid}@${host}`,
            `DTSTAMP:${stamp(new Date())}`,
            `DTSTART:${stamp(event.start)}`,
            `DTEND:${stamp(event.end)}`,
            `SUMMARY:${escapeText(event.title)}`,
            `DESCRIPTION:${escapeText(
                [event.courseTitle, event.description, event.url]
                    .filter(Boolean)
                    .join("\n"),
            )}`,
        );
        if (event.url) lines.push(`URL:${event.url}`);
        if (event.where) lines.push(`LOCATION:${escapeText(event.where)}`);
        lines.push("END:VEVENT");
    }
    lines.push("END:VCALENDAR");
    return lines.map(fold).join("\r\n") + "\r\n";
}

/**
 * The courses whose events a person sees: the ones they are in, the ones they created or mentor, and every course for the
 * people who manage the site's courses.
 */
export async function calendarCourseIds(domain: mongoose.Types.ObjectId, user: any): Promise<string[]> {
    const ids = new Set<string>((user.purchases ?? []).map((p: any) => p.courseId));
    const all = (user.permissions ?? []).includes("course:manage_any");
    const staffed: any[] = await (CourseModel as any).find(
        all ? { domain, type: { $ne: "blog" } } : { domain, $or: [{ creatorId: user.userId }, { mentors: user.userId }] },
        { courseId: 1 },
    );
    staffed.forEach((c) => ids.add(c.courseId));
    return Array.from(ids);
}
