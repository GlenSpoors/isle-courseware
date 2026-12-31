import type { InternalUser } from "@courselit/orm-models";
import GQLContext from "@/models/GQLContext";
import LessonModel, { type Lesson } from "@/models/Lesson";
import CourseModel, { type InternalCourse } from "@/models/Course";
import UserModel from "@/models/User";
import SubmissionModel, {
    type Submission,
    type SubmissionFile,
    type SubmissionStatus,
} from "@/models/Submission";
import constants from "@/config/constants";
import { responses } from "@/config/strings";
import { checkIfAuthenticated } from "@/lib/graphql";
import { deleteMedia, sealMedia } from "@/services/medialit";
import { getMedia } from "../media/logic";
import { canManageCourseInContext } from "../courses/permissions";
import { markLessonCompleted } from "../lessons/logic";
import {
    emailMentorsOfSubmission,
    emailStudentOfFeedback,
} from "./emails";
import { attachMarks, markFromFeedback } from "../marks/logic";
import type { ActivitySettings } from "@courselit/common-models";

const MAX_TEXT_LENGTH = 20000;
const MAX_FILES = 10;
const STATUSES: SubmissionStatus[] = ["submitted", "done", "needs-work"];

const settingsOf = (lesson: Pick<Lesson, "activity">): Required<Pick<ActivitySettings, "submissionType" | "visibility">> &
    ActivitySettings => ({
    submissionType: "either",
    visibility: "mentors",
    ...(lesson.activity ?? {}),
});

function isStaff(course: Pick<InternalCourse, "creatorId" | "mentors">, ctx: GQLContext): boolean {
    return (
        canManageCourseInContext(course, ctx) ||
        (course.mentors ?? []).includes(ctx.user.userId)
    );
}

async function loadActivity(lessonId: string, ctx: GQLContext) {
    checkIfAuthenticated(ctx);
    const lesson: Lesson | null = await LessonModel.findOne({
        lessonId,
        domain: ctx.subdomain._id,
    });
    if (!lesson || lesson.type !== constants.activity) {
        throw new Error(responses.item_not_found);
    }
    const course = await CourseModel.findOne({
        courseId: lesson.courseId,
        domain: ctx.subdomain._id,
    });
    if (!course) {
        throw new Error(responses.item_not_found);
    }
    const staff = isStaff(course, ctx);
    if (!lesson.published && !staff) {
        throw new Error(responses.item_not_found);
    }
    const enrolled = (ctx.user.purchases ?? []).some(
        (purchase) => purchase.courseId === course.courseId,
    );
    return { lesson, course, staff, enrolled, settings: settingsOf(lesson) };
}

async function loadCourseAsStaff(courseId: string, ctx: GQLContext) {
    checkIfAuthenticated(ctx);
    const course = await CourseModel.findOne({
        courseId,
        domain: ctx.subdomain._id,
    });
    if (!course) {
        throw new Error(responses.item_not_found);
    }
    if (!isStaff(course, ctx)) {
        throw new Error(responses.action_not_allowed);
    }
    return course;
}

async function namesOf(userIds: string[], ctx: GQLContext) {
    const users = userIds.length
        ? await UserModel.find({
              domain: ctx.subdomain._id,
              userId: { $in: Array.from(new Set(userIds)) },
          }).select("userId name email")
        : [];
    return new Map(users.map((user) => [user.userId, user]));
}

async function presentFiles(files: SubmissionFile[] = []) {
    const out: Record<string, unknown>[] = [];
    for (const file of files) {
        let resolved: { file?: string } | undefined;
        try {
            // Private files get a short-lived address here, for people allowed to see them.
            resolved = await getMedia({
                mediaId: file.mediaId,
                access: "private",
            });
        } catch {
            /* leave the file listed without a link */
        }
        out.push({
            mediaId: file.mediaId,
            originalFileName: file.originalFileName,
            mimeType: file.mimeType,
            size: file.size,
            file: resolved?.file,
        });
    }
    return out;
}

async function present(
    submission: Submission,
    users: Map<string, Pick<InternalUser, "name" | "email">>,
    options: { feedback: boolean; email: boolean },
) {
    const user = users.get(submission.userId);
    return {
        submissionId: submission.submissionId,
        lessonId: submission.lessonId,
        courseId: submission.courseId,
        userId: submission.userId,
        userName: user?.name || user?.email?.split("@")[0] || "Member",
        userEmail: options.email ? user?.email : undefined,
        text: submission.text,
        files: await presentFiles(submission.files),
        status: submission.status,
        version: submission.version,
        createdAt: submission.createdAt,
        updatedAt: submission.updatedAt,
        feedback: options.feedback
            ? (submission.feedback ?? []).map((item) => ({
                  authorName: item.authorName,
                  text: item.text,
                  createdAt: item.createdAt,
              }))
            : [],
    };
}

/** The signed-in student's own submission for an activity (null if none yet). */
export const getMySubmission = async (lessonId: string, ctx: GQLContext) => {
    const { lesson } = await loadActivity(lessonId, ctx);
    const submission = await SubmissionModel.findOne({
        domain: ctx.subdomain._id,
        lessonId: lesson.lessonId,
        userId: ctx.user.userId,
    });
    if (!submission) return null;
    const users = await namesOf([ctx.user.userId], ctx);
    return present(submission, users, { feedback: true, email: false });
};

/**
 * Submissions for an activity. Mentors and managers see all of them, with feedback.
 * A student sees the others' (without feedback) only if the activity is shared with the
 * course and they have handed theirs in first.
 */
export const getActivitySubmissions = async (
    lessonId: string,
    ctx: GQLContext,
) => {
    const { lesson, staff, enrolled, settings } = await loadActivity(
        lessonId,
        ctx,
    );
    const query: Record<string, unknown> = {
        domain: ctx.subdomain._id,
        lessonId: lesson.lessonId,
    };
    if (!staff) {
        if (settings.visibility !== "course" || !enrolled) return [];
        const mine = await SubmissionModel.exists({
            ...query,
            userId: ctx.user.userId,
        });
        if (!mine) return [];
        query.userId = { $ne: ctx.user.userId };
    }
    const submissions = await SubmissionModel.find(query).sort({
        updatedAt: -1,
    });
    const users = await namesOf(
        submissions.map((submission) => submission.userId),
        ctx,
    );
    const presented = await Promise.all(
        submissions.map((submission) =>
            present(submission, users, { feedback: staff, email: staff }),
        ),
    );
    return staff ? attachMarks(presented, ctx) : presented;
};

/** Everything handed in across a course, for mentors and managers. */
export const getCourseSubmissions = async (
    courseId: string,
    status: string | undefined,
    ctx: GQLContext,
) => {
    const course = await loadCourseAsStaff(courseId, ctx);
    const query: Record<string, unknown> = {
        domain: ctx.subdomain._id,
        courseId: course.courseId,
    };
    if (status && STATUSES.includes(status as SubmissionStatus)) {
        query.status = status;
    }
    const submissions = await SubmissionModel.find(query).sort({
        updatedAt: -1,
    });
    const users = await namesOf(
        submissions.map((submission) => submission.userId),
        ctx,
    );
    const lessons: Pick<Lesson, "lessonId" | "title">[] = await LessonModel.find({
        domain: ctx.subdomain._id,
        courseId: course.courseId,
        type: constants.activity,
    }).select("lessonId title");
    const titles = new Map(lessons.map((l) => [l.lessonId, l.title]));
    const presented = await Promise.all(
        submissions.map(async (submission) => ({
            ...(await present(submission, users, {
                feedback: true,
                email: true,
            })),
            activityTitle: titles.get(submission.lessonId) ?? "",
        })),
    );
    return attachMarks(presented, ctx);
};

/** A student hands in (or hands in again) an activity. */
export const submitActivity = async ({
    lessonId,
    text,
    filesJson,
    ctx,
}: {
    lessonId: string;
    text?: string;
    filesJson?: string;
    ctx: GQLContext;
}) => {
    const { lesson, enrolled, settings } = await loadActivity(lessonId, ctx);
    if (!enrolled) {
        throw new Error(responses.not_enrolled);
    }

    const body = (text ?? "").trim();
    if (body.length > MAX_TEXT_LENGTH) {
        throw new Error("That is too long. Please shorten your answer.");
    }
    let files: SubmissionFile[] = [];
    if (filesJson) {
        const parsed = JSON.parse(filesJson);
        if (!Array.isArray(parsed)) throw new Error(responses.invalid_input);
        files = parsed
            .filter((file: Partial<SubmissionFile>) => file?.mediaId)
            .slice(0, MAX_FILES)
            .map((file: Partial<SubmissionFile>) => ({
                mediaId: String(file.mediaId),
                originalFileName: file.originalFileName,
                mimeType: file.mimeType,
                size: file.size,
                access: "private",
            }));
    }

    if (settings.submissionType === "text") files = [];
    if (settings.submissionType === "file") {
        if (files.length === 0) {
            throw new Error("Please attach a file.");
        }
    } else if (settings.submissionType === "text") {
        if (!body) throw new Error("Please write your answer.");
    } else if (!body && files.length === 0) {
        throw new Error("Please write something or attach a file.");
    }

    const existing = await SubmissionModel.findOne({
        domain: ctx.subdomain._id,
        lessonId: lesson.lessonId,
        userId: ctx.user.userId,
    });

    // Make new files permanent; delete files that were taken out.
    const previousIds = new Set<string>(
        (existing?.files ?? []).map((file: SubmissionFile) => file.mediaId),
    );
    for (const file of files) {
        if (!previousIds.has(file.mediaId)) {
            await sealMedia(file.mediaId);
        }
    }
    const keepIds = new Set(files.map((file) => file.mediaId));
    for (const id of Array.from(previousIds)) {
        if (!keepIds.has(id)) {
            await deleteMedia(id).catch(() => undefined);
        }
    }

    let submission: Submission;
    if (existing) {
        existing.text = body;
        existing.files = files;
        existing.status = "submitted";
        existing.version = (existing.version ?? 1) + 1;
        submission = await existing.save();
    } else {
        submission = await SubmissionModel.create({
            domain: ctx.subdomain._id,
            courseId: lesson.courseId,
            lessonId: lesson.lessonId,
            userId: ctx.user.userId,
            text: body,
            files,
        });
    }

    // Handing it in counts as completing the part.
    try {
        await markLessonCompleted(lesson.lessonId, ctx);
    } catch {
        /* already complete, or not completable: not an error for the student */
    }

    const course = await CourseModel.findOne({
        courseId: lesson.courseId,
        domain: ctx.subdomain._id,
    });
    if (course) {
        await emailMentorsOfSubmission({
            ctx,
            course,
            lesson,
            studentName: ctx.user.name || ctx.user.email,
            text: body,
            fileCount: files.length,
            resubmitted: !!existing,
        });
    }

    const users = await namesOf([ctx.user.userId], ctx);
    return present(submission, users, { feedback: true, email: false });
};

/** A mentor or manager replies to a submission and may mark it done or needs-more-work. */
export const addSubmissionFeedback = async ({
    submissionId,
    text,
    status,
    mark,
    ctx,
}: {
    submissionId: string;
    text?: string;
    status?: string;
    // A mark for the activity's assessment; null clears it, undefined leaves it.
    mark?: number | null;
    ctx: GQLContext;
}) => {
    checkIfAuthenticated(ctx);
    const submission = await SubmissionModel.findOne({
        domain: ctx.subdomain._id,
        submissionId,
    });
    if (!submission) {
        throw new Error(responses.item_not_found);
    }
    const course = await loadCourseAsStaff(submission.courseId, ctx);

    const body = (text ?? "").trim();
    if (!body && !status && mark === undefined) {
        throw new Error(responses.invalid_input);
    }
    if (status && !STATUSES.includes(status as SubmissionStatus)) {
        throw new Error(responses.invalid_input);
    }
    if (body) {
        if (body.length > MAX_TEXT_LENGTH) {
            throw new Error("That is too long. Please shorten it.");
        }
        submission.feedback.push({
            authorId: ctx.user.userId,
            authorName: ctx.user.name || ctx.user.email,
            text: body,
            createdAt: new Date(),
        });
    }
    if (status) {
        submission.status = status as SubmissionStatus;
    }
    // Set the mark first: it is checked against the assessment, and a bad mark stops everything.
    if (mark !== undefined) {
        await markFromFeedback({
            ctx,
            courseId: submission.courseId,
            lessonId: submission.lessonId,
            userId: submission.userId,
            value: mark,
        });
    }
    await submission.save();

    const lesson: Lesson | null = await LessonModel.findOne({
        lessonId: submission.lessonId,
        domain: ctx.subdomain._id,
    });
    if (lesson) {
        await emailStudentOfFeedback({
            ctx,
            course,
            lesson,
            submission,
            text: body,
            status,
        });
    }

    const users = await namesOf([submission.userId], ctx);
    return present(submission, users, { feedback: true, email: true });
};

// ---- Mentors of a course (set by someone who can manage the course) ----

async function loadCourseAsManager(courseId: string, ctx: GQLContext) {
    checkIfAuthenticated(ctx);
    const course = await CourseModel.findOne({
        courseId,
        domain: ctx.subdomain._id,
    });
    if (!course) {
        throw new Error(responses.item_not_found);
    }
    if (!canManageCourseInContext(course, ctx)) {
        throw new Error(responses.action_not_allowed);
    }
    return course;
}

async function mentorList(course: Pick<InternalCourse, "mentors">, ctx: GQLContext) {
    const users = await namesOf(course.mentors ?? [], ctx);
    return (course.mentors ?? []).map((userId: string) => ({
        userId,
        name: users.get(userId)?.name ?? "",
        email: users.get(userId)?.email ?? "",
    }));
}

export const getCourseMentors = async (courseId: string, ctx: GQLContext) => {
    const course = await loadCourseAsManager(courseId, ctx);
    return mentorList(course, ctx);
};

export const addCourseMentor = async (
    courseId: string,
    email: string,
    ctx: GQLContext,
) => {
    const course = await loadCourseAsManager(courseId, ctx);
    const user = await UserModel.findOne({
        domain: ctx.subdomain._id,
        email: (email ?? "").trim().toLowerCase(),
    });
    if (!user) {
        throw new Error(
            "No account has that email address. Ask them to sign in once first.",
        );
    }
    if (!(course.mentors ?? []).includes(user.userId)) {
        course.mentors = [...(course.mentors ?? []), user.userId];
        await course.save();
    }
    return mentorList(course, ctx);
};

export const removeCourseMentor = async (
    courseId: string,
    userId: string,
    ctx: GQLContext,
) => {
    const course = await loadCourseAsManager(courseId, ctx);
    course.mentors = (course.mentors ?? []).filter((id: string) => id !== userId);
    await course.save();
    return mentorList(course, ctx);
};

/** Whether the signed-in user can give feedback in a course (mentor or manager). */
export const isCourseStaff = async (courseId: string, ctx: GQLContext) => {
    if (!ctx.user) return false;
    const course = await CourseModel.findOne({
        courseId,
        domain: ctx.subdomain._id,
    });
    return course ? isStaff(course, ctx) : false;
};
