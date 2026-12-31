import GQLContext from "@/models/GQLContext";
import CourseModel, { type InternalCourse } from "@/models/Course";
import UserModel from "@/models/User";
import EnrolmentModel from "@/models/Enrolment";
import LessonModel, { type Lesson } from "@/models/Lesson";
import constants from "@/config/constants";
import { AssessmentModel, MarkModel, type Assessment } from "@/models/Marks";
import { responses } from "@/config/strings";
import { checkIfAuthenticated } from "@/lib/graphql";
import { canManageCourseInContext } from "../courses/permissions";
import { ensureRecords } from "../classes/logic";
import { isMedia } from "@/lib/product-kinds";
import { addMailJob } from "@/services/queue";
import {
    brandedEmail,
    checkPermission,
    emailButton,
    escapeHtml,
    getEmailFrom,
} from "@courselit/utils";
import { UIConstants } from "@courselit/common-models";

const permissions = UIConstants.permissions;

/** One change sent from the marks table. The browser sends it, so each part is checked before it is used. */
interface MarkEntry {
    assessmentId: unknown;
    userId: unknown;
    value?: unknown;
    released?: unknown;
    note?: unknown;
}

/** A submission as the feedback screens show it, with its mark once attachMarks has added it. */
interface MarkedItem {
    lessonId: string;
    userId: string;
    assessment?: Pick<Assessment, "assessmentId" | "title" | "maxMark">;
    mark?: number | null;
    markReleased?: boolean;
}

const isStaffOf = (course: Pick<InternalCourse, "creatorId" | "mentors">, ctx: GQLContext) =>
    canManageCourseInContext(course, ctx) ||
    (course.mentors ?? []).includes(ctx.user.userId);

/** The courses the signed-in person can see marks for: all for admins, theirs for mentors. */
async function staffCourses(ctx: GQLContext) {
    checkIfAuthenticated(ctx);
    const courses = await CourseModel.find({
        domain: ctx.subdomain._id,
        type: { $in: ["course", "COURSE"] },
    } as any).select("courseId title creatorId mentors kind type");
    // Only things made as courses: albums, books and galleries have no marks.
    return courses.filter((course) => !isMedia(course) && isStaffOf(course, ctx));
}

async function courseAsStaff(courseId: string, ctx: GQLContext) {
    checkIfAuthenticated(ctx);
    const course = await CourseModel.findOne({
        courseId,
        domain: ctx.subdomain._id,
    });
    if (!course) throw new Error(responses.item_not_found);
    if (!isStaffOf(course, ctx)) throw new Error(responses.action_not_allowed);
    return course;
}

const presentAssessment = (a: Assessment) => ({
    assessmentId: a.assessmentId,
    courseId: a.courseId,
    title: a.title,
    category: a.category ?? "",
    maxMark: a.maxMark,
    weight: a.weight ?? 0,
    lessonId: a.lessonId ?? "",
    dueDate: a.dueDate ?? "",
    archived: !!a.archived,
    order: a.order ?? 0,
});

/**
 * Everything the master marks table needs for the courses the person can see: courses,
 * assessments, enrolled students (with id numbers) and every mark.
 */
export const getMarksOverview = async (ctx: GQLContext) => {
    const courses = await staffCourses(ctx);
    const ids = courses.map((c) => c.courseId);
    if (!ids.length) {
        return { courses: [], assessments: [], students: [], marks: [] };
    }
    const assessments = await AssessmentModel.find({
        domain: ctx.subdomain._id,
        courseId: { $in: ids },
    }).sort({ courseId: 1, order: 1, createdAt: 1 });
    const users = await UserModel.find({
        domain: ctx.subdomain._id,
        "purchases.courseId": { $in: ids },
    }).select("userId name email purchases");
    const records = await ensureRecords(
        users.map((u) => u.userId),
        ctx,
    );
    const enrolments: { userId: string; courseId: string; status: string }[] = await EnrolmentModel.find({
        domain: ctx.subdomain._id,
        courseId: { $in: ids },
    }).select("courseId userId status");
    const status = new Map(
        enrolments.map((e) => [`${e.userId}|${e.courseId}`, e.status]),
    );
    const marks = await MarkModel.find({
        domain: ctx.subdomain._id,
        courseId: { $in: ids },
    }).select("assessmentId userId value released note courseId");

    return {
        courses: courses.map((c) => ({ courseId: c.courseId, title: c.title })),
        assessments: assessments.map(presentAssessment),
        students: users
            .map((u) => ({
                userId: u.userId,
                name: u.name || "",
                email: u.email,
                studentNumber: records.get(u.userId)?.studentNumber ?? "",
                // courseId -> enrolment status, for the courses this person can see
                enrolled: Object.fromEntries(
                    (u.purchases ?? [])
                        .filter((p) => ids.includes(p.courseId))
                        .map((p) => [
                            p.courseId,
                            status.get(`${u.userId}|${p.courseId}`) ?? "enrolled",
                        ]),
                ),
            }))
            .sort((a, b) =>
                String(a.name || a.email).localeCompare(String(b.name || b.email)),
            ),
        marks: marks.map((m) => ({
            a: m.assessmentId,
            u: m.userId,
            v: m.value,
            r: !!m.released,
            n: m.note ?? "",
        })),
    };
};

// ---- Assessments ----

const num = (value: unknown, fallback: number) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
};

export const createAssessment = async ({
    courseId,
    title,
    category,
    maxMark,
    weight,
    lessonId,
    dueDate,
    ctx,
}: {
    courseId: string;
    title: string;
    category?: string;
    maxMark?: number;
    weight?: number;
    lessonId?: string;
    dueDate?: string;
    ctx: GQLContext;
}) => {
    const course = await courseAsStaff(courseId, ctx);
    const name = (title ?? "").trim();
    if (!name) throw new Error(responses.invalid_input);
    const max = num(maxMark, 100);
    if (max <= 0) throw new Error("The maximum mark must be more than zero.");
    const count = await AssessmentModel.countDocuments({
        domain: ctx.subdomain._id,
        courseId: course.courseId,
    });
    const created = await AssessmentModel.create({
        domain: ctx.subdomain._id,
        courseId: course.courseId,
        title: name,
        category: (category ?? "").trim(),
        maxMark: max,
        weight: Math.max(0, num(weight, 0)),
        lessonId: lessonId || undefined,
        dueDate: dueDate || undefined,
        order: count,
    });
    return presentAssessment(created);
};

export const updateAssessment = async ({
    assessmentId,
    fieldsJson,
    ctx,
}: {
    assessmentId: string;
    fieldsJson: string;
    ctx: GQLContext;
}) => {
    const assessment = await AssessmentModel.findOne({
        domain: ctx.subdomain._id,
        assessmentId,
    });
    if (!assessment) throw new Error(responses.item_not_found);
    await courseAsStaff(assessment.courseId, ctx);
    const f = JSON.parse(fieldsJson);
    if (typeof f.title === "string" && f.title.trim()) {
        assessment.title = f.title.trim();
    }
    if (typeof f.category === "string") assessment.category = f.category.trim();
    if (f.weight !== undefined) assessment.weight = Math.max(0, num(f.weight, 0));
    if (f.maxMark !== undefined) {
        const max = num(f.maxMark, assessment.maxMark);
        if (max <= 0) throw new Error("The maximum mark must be more than zero.");
        // Lowering the maximum below an existing mark would make that mark invalid.
        const over = await MarkModel.exists({
            domain: ctx.subdomain._id,
            assessmentId,
            value: { $gt: max },
        });
        if (over) {
            throw new Error(
                "Some marks are higher than that. Change those marks first.",
            );
        }
        assessment.maxMark = max;
    }
    if (f.lessonId !== undefined) assessment.lessonId = f.lessonId || undefined;
    if (f.dueDate !== undefined) assessment.dueDate = f.dueDate || undefined;
    if (f.archived !== undefined) assessment.archived = !!f.archived;
    await assessment.save();
    return presentAssessment(assessment);
};

/** Deleting is only possible while nothing has been marked; otherwise archive it. */
export const deleteAssessment = async (assessmentId: string, ctx: GQLContext) => {
    const assessment = await AssessmentModel.findOne({
        domain: ctx.subdomain._id,
        assessmentId,
    });
    if (!assessment) throw new Error(responses.item_not_found);
    await courseAsStaff(assessment.courseId, ctx);
    const marked = await MarkModel.exists({
        domain: ctx.subdomain._id,
        assessmentId,
    });
    if (marked) {
        throw new Error(
            "Marks have been recorded for this, so it can't be deleted. Archive it instead.",
        );
    }
    await AssessmentModel.deleteOne({ domain: ctx.subdomain._id, assessmentId });
    return true;
};

// ---- Marks ----

/**
 * Set or clear a mark and/or release it, keeping a history entry for each change.
 * Returns true if anything changed.
 */
export async function applyMark({
    ctx,
    assessment,
    userId,
    value,
    released,
    note,
    reason,
}: {
    ctx: GQLContext;
    assessment: Assessment;
    userId: string;
    // undefined = leave as is, null = clear
    value?: number | null;
    released?: boolean;
    note?: string;
    reason?: string;
}): Promise<boolean> {
    if (value !== undefined && value !== null) {
        if (!Number.isFinite(value) || value < 0 || value > assessment.maxMark) {
            throw new Error(
                `A mark for "${assessment.title}" must be between 0 and ${assessment.maxMark}.`,
            );
        }
    }
    let mark = await MarkModel.findOne({
        domain: ctx.subdomain._id,
        assessmentId: assessment.assessmentId,
        userId,
    });
    if (!mark) {
        if (value === undefined && released === undefined && note === undefined) {
            return false;
        }
        mark = new MarkModel({
            domain: ctx.subdomain._id,
            courseId: assessment.courseId,
            assessmentId: assessment.assessmentId,
            userId,
            value: null,
            released: false,
            history: [],
        });
    }
    const from = mark.value ?? null;
    const releasedFrom = !!mark.released;
    const to = value === undefined ? from : value;
    const releasedTo = released === undefined ? releasedFrom : !!released;
    const noteChanged = note !== undefined && note !== (mark.note ?? "");
    if (to === from && releasedTo === releasedFrom && !noteChanged) return false;

    const action =
        to !== from
            ? to === null
                ? "clear"
                : "set"
            : releasedTo !== releasedFrom
              ? releasedTo
                  ? "release"
                  : "hide"
              : "note";
    mark.value = to;
    mark.released = releasedTo;
    if (note !== undefined) mark.note = note;
    mark.history.push({
        at: new Date(),
        by: ctx.user.userId,
        byName: ctx.user.name || ctx.user.email,
        action,
        from,
        to,
        releasedFrom,
        releasedTo,
        reason: reason || undefined,
    });
    await mark.save();
    // Newly released (whether by itself or together with setting the value).
    if (releasedTo && !releasedFrom) {
        void notifyMarkReleased(ctx, assessment, userId);
    }
    return true;
}

/** Tells a student their mark for an assessment has been released (it is on their Marks page). Never blocks the release. */
async function notifyMarkReleased(ctx: GQLContext, assessment: Assessment, userId: string) {
    try {
        const student = await UserModel.findOne({ domain: ctx.subdomain._id, userId });
        if (!student?.email || student.active === false) return;
        const course = await CourseModel.findOne({ domain: ctx.subdomain._id, courseId: assessment.courseId });
        const bodyHtml = `<p style="margin:0 0 12px">Your mark for <strong>${escapeHtml(assessment.title)}</strong>${course ? ` in <strong>${escapeHtml(course.title)}</strong>` : ""} has been released.</p>${emailButton(`${ctx.address}/dashboard/marks`, "See your marks")}`;
        await addMailJob({
            to: [student.email],
            subject: `Your mark for ${assessment.title} has been released`,
            body: brandedEmail({
                siteTitle: ctx.subdomain.settings?.title || ctx.subdomain.name || "",
                siteUrl: ctx.address,
                bodyHtml,
            }),
            from: getEmailFrom({
                name: ctx.subdomain.settings?.title || ctx.subdomain.name,
                email: process.env.EMAIL_FROM || "",
            }),
        });
    } catch (e) {
        // eslint-disable-next-line no-console
        console.log("Could not send the marks-released email", e);
    }
}

/**
 * Batch of changes from the table: [{ assessmentId, userId, value?, released?, note? }].
 * The whole batch is checked first, then applied; `reason` goes into each history entry.
 */
export const setMarks = async (
    entriesJson: string,
    reason: string | undefined,
    ctx: GQLContext,
) => {
    checkIfAuthenticated(ctx);
    const entries: MarkEntry[] = JSON.parse(entriesJson);
    if (!Array.isArray(entries) || entries.length > 5000) {
        throw new Error(responses.invalid_input);
    }
    const assessmentIds = Array.from(
        new Set(entries.map((e: MarkEntry) => String(e.assessmentId))),
    );
    const assessments = await AssessmentModel.find({
        domain: ctx.subdomain._id,
        assessmentId: { $in: assessmentIds },
    });
    const byId = new Map(assessments.map((a) => [a.assessmentId, a]));
    const courseIds = Array.from(new Set(assessments.map((a) => a.courseId)));
    const courses = await CourseModel.find({
        domain: ctx.subdomain._id,
        courseId: { $in: courseIds },
    });
    const allowed = new Set(
        courses.filter((c) => isStaffOf(c, ctx)).map((c) => c.courseId),
    );
    const users = await UserModel.find({
        domain: ctx.subdomain._id,
        userId: { $in: Array.from(new Set(entries.map((e: MarkEntry) => String(e.userId)))) },
    }).select("userId purchases");
    const enrolledIn = new Map(
        users.map((u) => [
            u.userId,
            new Set((u.purchases ?? []).map((p) => p.courseId)),
        ]),
    );

    for (const e of entries) {
        const assessment = byId.get(String(e.assessmentId));
        if (!assessment) throw new Error(responses.item_not_found);
        if (!allowed.has(assessment.courseId)) {
            throw new Error(responses.action_not_allowed);
        }
        if (!enrolledIn.get(String(e.userId))?.has(assessment.courseId)) {
            throw new Error("That student is not enrolled in this course.");
        }
        if (e.value !== undefined && e.value !== null) {
            const v = Number(e.value);
            if (!Number.isFinite(v) || v < 0 || v > assessment.maxMark) {
                throw new Error(
                    `A mark for "${assessment.title}" must be between 0 and ${assessment.maxMark}.`,
                );
            }
        }
    }
    let changed = 0;
    for (const e of entries) {
        const assessment = byId.get(String(e.assessmentId));
        if (!assessment) continue;
        const did = await applyMark({
            ctx,
            assessment,
            userId: String(e.userId),
            value:
                e.value === undefined
                    ? undefined
                    : e.value === null
                      ? null
                      : Number(e.value),
            released: e.released === undefined ? undefined : !!e.released,
            note: e.note === undefined ? undefined : String(e.note),
            reason: reason?.slice(0, 500),
        });
        if (did) changed++;
    }
    return { changed };
};

export const getMarkHistory = async (
    assessmentId: string,
    userId: string,
    ctx: GQLContext,
) => {
    const assessment = await AssessmentModel.findOne({
        domain: ctx.subdomain._id,
        assessmentId,
    });
    if (!assessment) throw new Error(responses.item_not_found);
    await courseAsStaff(assessment.courseId, ctx);
    const mark = await MarkModel.findOne({
        domain: ctx.subdomain._id,
        assessmentId,
        userId,
    });
    return (mark?.history ?? []).map((h) => ({
        at: h.at,
        byName: h.byName,
        action: h.action,
        from: h.from ?? null,
        to: h.to ?? null,
        releasedFrom: h.releasedFrom,
        releasedTo: h.releasedTo,
        reason: h.reason ?? "",
    }));
};

/** A student's own released marks, across courses. */
export const getMyMarks = async (ctx: GQLContext) => {
    checkIfAuthenticated(ctx);
    return releasedMarksOf(ctx.user.userId, ctx);
};

/**
 * Staff: a student's released marks for the courses the staff member can see marks for (admins: all, mentors: theirs), so a
 * results statement can be issued for the student. Only released marks, like the student's own view.
 */
export const getStudentMarks = async (userId: string, ctx: GQLContext) => {
    const courses = await staffCourses(ctx);
    if (!courses.length) throw new Error(responses.action_not_allowed);
    return releasedMarksOf(userId, ctx, courses.map((c) => c.courseId));
};

/** Name and email of a student, for a statement issued by staff (same visibility as the marks table). */
export const getStudentHeader = async (userId: string, ctx: GQLContext) => {
    const courses = await staffCourses(ctx);
    if (!courses.length) throw new Error(responses.action_not_allowed);
    const ids = courses.map((c) => c.courseId);
    const user = await UserModel.findOne({ domain: ctx.subdomain._id, userId }).select("name email purchases");
    const theirs =
        !!user &&
        ((user.purchases ?? []).some((p) => ids.includes(p.courseId)) ||
            !!(await MarkModel.exists({ domain: ctx.subdomain._id, userId, courseId: { $in: ids } } as any)));
    if (!theirs) throw new Error(responses.item_not_found);
    return { name: user.name || user.email, email: user.email };
};

async function releasedMarksOf(userId: string, ctx: GQLContext, onlyCourseIds?: string[]) {
    const marks = await MarkModel.find({
        domain: ctx.subdomain._id,
        userId,
        released: true,
        value: { $ne: null },
    });
    if (!marks.length) return [];
    const assessments = await AssessmentModel.find({
        domain: ctx.subdomain._id,
        assessmentId: { $in: marks.map((m) => m.assessmentId) },
        archived: { $ne: true },
        ...(onlyCourseIds ? { courseId: { $in: onlyCourseIds } } : {}),
    });
    const byId = new Map(assessments.map((a) => [a.assessmentId, a]));
    const courses = await CourseModel.find({
        domain: ctx.subdomain._id,
        courseId: { $in: Array.from(new Set(assessments.map((a) => a.courseId))) },
    }).select("courseId title kind type");
    const titles = new Map(courses.filter((c) => !isMedia(c)).map((c) => [c.courseId, c.title]));
    return marks.flatMap((m) => {
        const a = byId.get(m.assessmentId);
        if (!a || !titles.has(a.courseId)) return [];
        return [
            {
                courseId: a.courseId,
                courseTitle: titles.get(a.courseId) ?? "",
                assessmentId: a.assessmentId,
                title: a.title,
                category: a.category ?? "",
                weight: a.weight ?? 0,
                maxMark: a.maxMark,
                value: m.value,
                note: m.note ?? "",
                updatedAt: m.updatedAt,
            },
        ];
    });
}

/** For the feedback screens: the assessment linked to an activity, and a student's mark on it. */
export async function attachMarks<T extends MarkedItem>(
    items: T[],
    ctx: GQLContext,
): Promise<T[]> {
    const lessonIds = Array.from(new Set(items.map((i) => i.lessonId)));
    if (!lessonIds.length) return items;
    const assessments = await AssessmentModel.find({
        domain: ctx.subdomain._id,
        lessonId: { $in: lessonIds },
        archived: { $ne: true },
    });
    if (!assessments.length) return items;
    const byLesson = new Map(assessments.map((a) => [a.lessonId, a]));
    const marks = await MarkModel.find({
        domain: ctx.subdomain._id,
        assessmentId: { $in: assessments.map((a) => a.assessmentId) },
    });
    const markOf = new Map(marks.map((m) => [`${m.assessmentId}|${m.userId}`, m]));
    for (const item of items) {
        const a = byLesson.get(item.lessonId);
        if (!a) continue;
        const m = markOf.get(`${a.assessmentId}|${item.userId}`);
        item.assessment = {
            assessmentId: a.assessmentId,
            title: a.title,
            maxMark: a.maxMark,
        };
        item.mark = m?.value ?? null;
        item.markReleased = !!m?.released;
    }
    return items;
}

/** Set the mark from feedback on a submission, if its activity has an assessment. */
export async function markFromFeedback({
    ctx,
    courseId,
    lessonId,
    userId,
    value,
}: {
    ctx: GQLContext;
    courseId: string;
    lessonId: string;
    userId: string;
    value: number | null;
}) {
    const assessment = await AssessmentModel.findOne({
        domain: ctx.subdomain._id,
        courseId,
        lessonId,
        archived: { $ne: true },
    });
    if (!assessment) {
        throw new Error(
            "This activity has no assessment yet. Add one on the Marks page first.",
        );
    }
    await applyMark({
        ctx,
        assessment,
        userId,
        value,
        reason: "Marked with feedback on a submission",
    });
}

/** The activities of a course (including those inside sessions), to link assessments to. */
export const getCourseActivities = async (courseId: string, ctx: GQLContext) => {
    const course = await courseAsStaff(courseId, ctx);
    const lessons: Pick<Lesson, "lessonId" | "title">[] = await LessonModel.find({
        domain: ctx.subdomain._id,
        courseId: course.courseId,
        type: constants.activity,
    }).select("lessonId title");
    return lessons.map((l) => ({ lessonId: l.lessonId, title: l.title }));
};

/**
 * Whether the Marks page is worth showing this person: admins and staff of any course, and people who have bought at
 * least one course that has an assessment. Not a permission (every route still checks for itself).
 */
export const getMarksAccess = async (ctx: GQLContext): Promise<boolean> => {
    checkIfAuthenticated(ctx);
    if (
        checkPermission(ctx.user.permissions ?? [], [
            permissions.manageAnyCourse,
            permissions.manageSite,
        ])
    )
        return true;
    if ((await staffCourses(ctx)).length) return true;
    const ids = (ctx.user.purchases ?? []).map((p) => p.courseId);
    if (!ids.length) return false;
    return !!(await AssessmentModel.exists({
        domain: ctx.subdomain._id,
        courseId: { $in: ids },
        archived: { $ne: true },
    }));
};
