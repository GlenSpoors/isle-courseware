import mongoose from "mongoose";
import { Constants } from "@courselit/common-models";
import { getEmailFrom } from "@courselit/utils";
import CourseModel from "./model/course";
import LessonModel from "./model/lesson";
import UserModel from "./model/user";
import { getDomain, getMemberships } from "./queries";
import { addMailJob } from "./handler";
import { getSiteUrl } from "../utils/get-site-url";
import { brandedEmail, emailButton } from "./email-brand";
import { sessionOccurrences } from "./live-repeat";
import { captureError, getDomainId } from "../observability/posthog";
import { logInfo } from "@/observability/logs";

/**
 * Reminders for live sessions and activity due dates: one email to each enrolled
 * person, about a day before. Each (item, person, kind) is recorded before the
 * mail is queued, so a restart can never send the same reminder twice.
 */

// How far ahead a reminder goes out.
export const REMINDER_WINDOW_MS = 24 * 60 * 60 * 1000;
const LOOP_MS = 5 * 60 * 1000;

const ReminderSentSchema = new mongoose.Schema({
    domain: { type: mongoose.Schema.Types.ObjectId, required: true },
    lessonId: { type: String, required: true },
    userId: { type: String, required: true },
    kind: { type: String, required: true },
    sentAt: { type: Date, default: Date.now },
});
ReminderSentSchema.index(
    { domain: 1, lessonId: 1, userId: 1, kind: 1 },
    { unique: true },
);
const ReminderSentModel =
    (mongoose.models.ReminderSent as mongoose.Model<any>) ||
    mongoose.model("ReminderSent", ReminderSentSchema);

const escapeHtml = (value: string) =>
    String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

/** "about 5 hours", "about 40 minutes", "less than a minute". */
export function describeLead(ms: number): string {
    const minutes = Math.round(ms / 60000);
    if (minutes < 1) return "less than a minute";
    if (minutes < 90) return `about ${minutes} minute${minutes === 1 ? "" : "s"}`;
    const hours = Math.round(minutes / 60);
    return `about ${hours} hour${hours === 1 ? "" : "s"}`;
}

export type ReminderKind = "live-24h" | "due-24h";

/** The items that need a reminder now: a start or due time inside the next 24 hours. */
export function pickReminders(
    lessons: {
        lessonId: string;
        type: string;
        content?: any;
        activity?: any;
        published: boolean;
    }[],
    nowMs: number,
): { lesson: any; kind: ReminderKind; atMs: number; key: string }[] {
    const due: { lesson: any; kind: ReminderKind; atMs: number; key: string }[] = [];
    for (const lesson of lessons) {
        if (!lesson.published) continue;
        const live = lesson.type === Constants.LessonType.LIVE;
        if (live && lesson.content?.repeat) {
            // A repeating session: each date in the next day gets its own reminder, recorded under
            // "live-24h:<date>" so one date's reminder never blocks the next.
            for (const occurrence of sessionOccurrences(lesson.content, {
                from: nowMs,
                horizon: nowMs + REMINDER_WINDOW_MS,
            })) {
                const atMs = occurrence.start.getTime();
                if (atMs > nowMs && atMs - nowMs <= REMINDER_WINDOW_MS) {
                    due.push({
                        lesson,
                        kind: "live-24h",
                        atMs,
                        key: `live-24h:${occurrence.date}`,
                    });
                }
            }
            continue;
        }
        const raw = live ? lesson.content?.startsAt : lesson.activity?.dueDate;
        if (!raw) continue;
        const atMs = new Date(raw).getTime();
        if (Number.isNaN(atMs)) continue;
        // Not yet in the past, and no more than a day away.
        if (atMs > nowMs && atMs - nowMs <= REMINDER_WINDOW_MS) {
            const kind: ReminderKind = live ? "live-24h" : "due-24h";
            due.push({ lesson, kind, atMs, key: kind });
        }
    }
    return due;
}

export function reminderEmail({
    kind,
    title,
    courseTitle,
    atMs,
    nowMs,
    link,
    siteTitle = "",
    unsubscribeUrl = "",
}: {
    kind: ReminderKind;
    title: string;
    courseTitle: string;
    atMs: number;
    nowMs: number;
    link: string;
    siteTitle?: string;
    unsubscribeUrl?: string;
}) {
    const lead = describeLead(atMs - nowMs);
    const when = new Date(atMs).toUTCString();
    const live = kind === "live-24h";
    const subject = live
        ? `Reminder: ${title} starts in ${lead}`
        : `Reminder: ${title} is due in ${lead}`;
    const body = brandedEmail({
        siteTitle,
        bodyHtml: `<h2 style="font-size:18px;margin:0 0 12px">${escapeHtml(title)}</h2>
<p style="margin:0 0 12px">${live ? "Live session in" : "Due in"} <strong>${escapeHtml(courseTitle)}</strong>: ${live ? "it starts" : "it is due"} in ${lead} (${escapeHtml(when)}).</p>
${emailButton(link, live ? "Open the session" : "Open the activity")}${unsubscribeUrl ? `<p style="margin:16px 0 0;font-size:12px;color:#6c645a">Do not want these reminders? <a href="${escapeHtml(unsubscribeUrl)}" style="color:#6c645a">Turn them off</a>.</p>` : ""}`,
    });
    return { subject, body };
}

export async function sendDueReminders(nowMs = Date.now()): Promise<number> {
    const lessons: any[] = await (LessonModel as any).find({
        $or: [
            { type: Constants.LessonType.LIVE, "content.startsAt": { $exists: true } },
            { type: Constants.LessonType.ACTIVITY, "activity.dueDate": { $exists: true } },
        ],
        published: true,
    }).lean();

    let sent = 0;
    for (const { lesson, kind, atMs, key } of pickReminders(lessons, nowMs)) {
        try {
            const course: any = await (CourseModel as any).findOne({
                domain: lesson.domain,
                courseId: lesson.courseId,
                published: true,
            }).lean();
            if (!course) continue;
            const domain = await getDomain(lesson.domain);
            if (!domain) continue;

            const memberships = await getMemberships(
                course.courseId,
                Constants.MembershipEntityType.COURSE,
                course.domain,
            );
            const users: any[] = await (UserModel as any).find({
                domain: course.domain,
                userId: { $in: memberships.map((m) => m.userId) },
            }).lean();

            // A part is opened through its session.
            const target = lesson.parentLessonId || lesson.lessonId;
            const link = `${getSiteUrl(domain as any)}/course/${course.slug}/${course.courseId}/${target}`;
            const siteBase = getSiteUrl(domain as any);
            const emailFor = (user: any) =>
                reminderEmail({
                    kind,
                    title: lesson.title,
                    courseTitle: course.title,
                    atMs,
                    nowMs,
                    link,
                    siteTitle: (domain as any)?.settings?.title || "",
                    unsubscribeUrl: user.unsubscribeToken
                        ? `${siteBase}/api/unsubscribe/${user.unsubscribeToken}?reminders=1`
                        : "",
                });

            for (const user of users) {
                if (!user.email || user.active === false || user.remindersOff) continue;
                if (kind === "due-24h") {
                    // No need to remind someone who has already handed it in.
                    const handedIn = await mongoose.connection
                        .collection("submissions")
                        .findOne({
                            domain: lesson.domain,
                            lessonId: lesson.lessonId,
                            userId: user.userId,
                        });
                    if (handedIn) continue;
                }
                try {
                    // Record first: the unique index stops a second reminder.
                    await (ReminderSentModel as any).create({
                        domain: lesson.domain,
                        lessonId: lesson.lessonId,
                        userId: user.userId,
                        kind: key,
                    });
                } catch (err: any) {
                    if (err?.code === 11000) continue;
                    throw err;
                }
                const { subject, body } = emailFor(user);
                await addMailJob({
                    to: [user.email],
                    subject,
                    body,
                    from: getEmailFrom({
                        name:
                            (domain as any).settings?.title ||
                            (domain as any).name ||
                            "",
                        email: process.env.EMAIL_FROM || "",
                    }),
                    domainId: getDomainId(lesson.domain),
                });
                sent++;
            }
        } catch (err: any) {
            captureError({
                error: err,
                source: "processReminders.item",
                domainId: getDomainId(lesson.domain),
                context: { lesson_id: lesson.lessonId },
            });
        }
    }
    if (sent) {
        logInfo(`${sent} reminder emails queued`, {
            source: "processReminders.sent",
            domainId: getDomainId(),
        });
    }
    return sent;
}

export async function processReminders() {
    // eslint-disable-next-line no-constant-condition
    while (true) {
        try {
            await sendDueReminders();
        } catch (err: any) {
            captureError({
                error: err,
                source: "processReminders.loop",
                domainId: getDomainId(),
            });
        }
        await new Promise((resolve) => setTimeout(resolve, LOOP_MS));
    }
}
