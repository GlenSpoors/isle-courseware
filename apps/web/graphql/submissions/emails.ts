import type { InternalCourse } from "@/models/Course";
import type { Lesson } from "@/models/Lesson";
import type { Submission } from "@/models/Submission";
import GQLContext from "@/models/GQLContext";
import UserModel from "@/models/User";
import { addMailJob } from "@/services/queue";
import {
    brandedEmail,
    emailButton,
    escapeHtml,
    getEmailFrom,
} from "@courselit/utils";
import { error } from "@/services/logger";

type EmailCourse = Pick<InternalCourse, "courseId" | "creatorId" | "mentors" | "slug" | "title">;
type EmailLesson = Pick<Lesson, "lessonId" | "parentLessonId" | "title">;

const excerpt = (value: string, max = 400) => {
    const text = (value ?? "").trim();
    return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
};

function page(
    title: string,
    paragraphs: string[],
    link: string,
    linkText: string,
    ctx?: GQLContext,
) {
    return brandedEmail({
        siteTitle: ctx?.subdomain?.settings?.title || "",
        siteUrl: ctx?.address,
        bodyHtml: `<h2 style="font-size:18px;margin:0 0 12px">${escapeHtml(title)}</h2>
${paragraphs.map((p) => `<p style="margin:0 0 12px">${p}</p>`).join("")}
${emailButton(link, linkText)}`,
    });
}

const fromOf = (ctx: GQLContext) =>
    getEmailFrom({
        name: ctx.subdomain?.settings?.title || ctx.subdomain.name,
        email: process.env.EMAIL_FROM || "",
    });

/** The page a person opens to see the activity: its session if it is a part, else itself. */
function activityLink(ctx: GQLContext, course: EmailCourse, lesson: EmailLesson) {
    const target = lesson.parentLessonId || lesson.lessonId;
    return `${ctx.address}/course/${course.slug}/${course.courseId}/${target}`;
}

/**
 * Tell a course's mentors (or its creator, if it has none) that a student handed in work.
 * Never throws: a mail problem must not stop the student's hand-in.
 */
export async function emailMentorsOfSubmission({
    ctx,
    course,
    lesson,
    studentName,
    text,
    fileCount,
    resubmitted,
}: {
    ctx: GQLContext;
    course: EmailCourse;
    lesson: EmailLesson;
    studentName: string;
    text: string;
    fileCount: number;
    resubmitted: boolean;
}) {
    try {
        const ids: string[] = course.mentors?.length
            ? course.mentors
            : [course.creatorId];
        const people = await UserModel.find({
            domain: ctx.subdomain._id,
            userId: { $in: ids.filter((id) => id !== ctx.user.userId) },
        }).select("email");
        const to = people.map((p) => p.email).filter(Boolean);
        if (!to.length) return;

        const what = resubmitted ? "handed in again" : "handed in";
        const bits = [
            `<strong>${escapeHtml(studentName)}</strong> has ${what} <strong>${escapeHtml(lesson.title)}</strong> in ${escapeHtml(course.title)}.`,
        ];
        if (text) {
            bits.push(
                `<span style="white-space:pre-wrap">${escapeHtml(excerpt(text))}</span>`,
            );
        }
        if (fileCount) {
            bits.push(
                `${fileCount} file${fileCount === 1 ? "" : "s"} attached.`,
            );
        }
        await addMailJob({
            to,
            subject: `${studentName} ${what} ${lesson.title}`,
            body: page(
                `New work to look at`,
                bits,
                `${ctx.address}/dashboard/product/${course.courseId}/submissions`,
                "Open submissions",
                ctx,
            ),
            from: fromOf(ctx),
        });
    } catch (err: any) {
        error(`Could not email mentors about a submission: ${err.message}`);
    }
}

/** Tell a student their work has feedback or a new status. Never throws. */
export async function emailStudentOfFeedback({
    ctx,
    course,
    lesson,
    submission,
    text,
    status,
}: {
    ctx: GQLContext;
    course: EmailCourse;
    lesson: EmailLesson;
    submission: Pick<Submission, "userId">;
    text: string;
    status?: string;
}) {
    try {
        if (submission.userId === ctx.user.userId) return;
        const student = await UserModel.findOne({
            domain: ctx.subdomain._id,
            userId: submission.userId,
        }).select("email name");
        if (!student?.email) return;

        const mentor = ctx.user.name || "Your mentor";
        const bits: string[] = [];
        if (status === "done") {
            bits.push(
                `${escapeHtml(mentor)} marked <strong>${escapeHtml(lesson.title)}</strong> as done.`,
            );
        } else if (status === "needs-work") {
            bits.push(
                `${escapeHtml(mentor)} would like a little more work on <strong>${escapeHtml(lesson.title)}</strong>. You can change it and hand it in again.`,
            );
        } else {
            bits.push(
                `${escapeHtml(mentor)} left feedback on <strong>${escapeHtml(lesson.title)}</strong>.`,
            );
        }
        if (text) {
            bits.push(
                `<span style="white-space:pre-wrap">${escapeHtml(excerpt(text, 1500))}</span>`,
            );
        }
        await addMailJob({
            to: [student.email],
            subject:
                status === "needs-work"
                    ? `${lesson.title}: a little more work needed`
                    : `Feedback on ${lesson.title}`,
            body: page(
                "Feedback on your work",
                bits,
                activityLink(ctx, course, lesson),
                "See it",
                ctx,
            ),
            from: fromOf(ctx),
        });
    } catch (err: any) {
        error(`Could not email a student about feedback: ${err.message}`);
    }
}
