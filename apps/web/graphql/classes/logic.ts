import GQLContext from "@/models/GQLContext";
import CourseModel from "@/models/Course";
import { isResource } from "@/lib/product-kinds";
import UserModel from "@/models/User";
import StudentRecordModel from "@/models/StudentRecord";
import {
    AttendanceMarkModel,
    AttendanceSessionModel,
    type AttendanceStatus,
} from "@/models/Attendance";
import EnrolmentModel, {
    ENROLMENT_STATUSES,
    type EnrolmentStatus,
} from "@/models/Enrolment";
import CoursePolicyModel, { type PolicyPage } from "@/models/CoursePolicy";
import { POLICY_TEMPLATES } from "./policy-templates";
import { sealMedia } from "@/services/medialit";
import { responses } from "@/config/strings";
import { checkIfAuthenticated } from "@/lib/graphql";
import { canManageCourseInContext } from "../courses/permissions";

const STATUSES: AttendanceStatus[] = ["present", "absent", "late", "excused"];

async function loadCourseAsStaff(courseId: string, ctx: GQLContext) {
    checkIfAuthenticated(ctx);
    const course: any = await CourseModel.findOne({
        courseId,
        domain: ctx.subdomain._id,
    });
    if (!course) throw new Error(responses.item_not_found);
    const staff =
        canManageCourseInContext(course, ctx) ||
        (course.mentors ?? []).includes(ctx.user.userId);
    if (!staff) throw new Error(responses.action_not_allowed);
    return course;
}

/** The next free student number, like S00012. */
async function nextStudentNumber(ctx: GQLContext): Promise<string> {
    let n = (await StudentRecordModel.countDocuments({
        domain: ctx.subdomain._id,
    })) + 1;
    for (;;) {
        const candidate = `S${String(n).padStart(5, "0")}`;
        const taken = await StudentRecordModel.exists({
            domain: ctx.subdomain._id,
            studentNumber: candidate,
        });
        if (!taken) return candidate;
        n++;
    }
}

/** Make sure each person has a record (and so an id number); returns them by userId. */
export async function ensureRecords(userIds: string[], ctx: GQLContext) {
    const existing: any[] = await StudentRecordModel.find({
        domain: ctx.subdomain._id,
        userId: { $in: userIds },
    });
    const byUser = new Map(existing.map((r) => [r.userId, r]));
    for (const userId of userIds) {
        if (byUser.has(userId)) continue;
        // Created one at a time so numbers never clash.
        const created = await StudentRecordModel.create({
            domain: ctx.subdomain._id,
            userId,
            studentNumber: await nextStudentNumber(ctx),
        });
        byUser.set(userId, created);
    }
    return byUser;
}

const day = (date: Date | undefined) =>
    date ? new Date(date).toISOString().slice(0, 10) : "";

function presentEnrolment(e: any) {
    if (!e) return null;
    return {
        status: e.status,
        enrolledAt: day(e.enrolledAt),
        dateSource: e.dateSource,
        source: e.source,
        startDate: e.startDate ?? "",
        endDate: e.endDate ?? "",
        statusDate: e.statusDate ?? "",
        reason: e.reason ?? "",
        notes: e.notes ?? "",
        history: (e.history ?? []).map((h: any) => ({
            at: h.at,
            byName: h.byName,
            change: h.change,
        })),
    };
}

/**
 * Make sure everyone enrolled has a formal enrolment record. Anyone who was enrolled before
 * records existed gets one dated from their purchase record, which says where the date came from.
 */
async function ensureEnrolments(
    courseId: string,
    students: any[],
    ctx: GQLContext,
) {
    const existing: any[] = await EnrolmentModel.find({
        domain: ctx.subdomain._id,
        courseId,
    });
    const byUser = new Map(existing.map((e) => [e.userId, e]));
    for (const student of students) {
        if (byUser.has(student.userId)) continue;
        const purchase = (student.purchases ?? []).find(
            (p: any) => p.courseId === courseId,
        );
        const created = await EnrolmentModel.create({
            domain: ctx.subdomain._id,
            courseId,
            userId: student.userId,
            enrolledAt: purchase?.createdAt ?? new Date(),
            dateSource: purchase?.createdAt ? "purchase record" : "first seen",
            source: purchase ? "purchase" : "unknown",
            history: [
                {
                    at: new Date(),
                    by: ctx.user.userId,
                    byName: "System",
                    change: "Enrolment record created",
                },
            ],
        });
        byUser.set(student.userId, created);
    }
    return byUser;
}

/** The students of a course, its meetings, and every attendance mark, for staff. */
export const getClassRoster = async (courseId: string, ctx: GQLContext) => {
    const course = await loadCourseAsStaff(courseId, ctx);
    const students: any[] = await UserModel.find({
        domain: ctx.subdomain._id,
        "purchases.courseId": course.courseId,
    }).select("userId name email avatar active purchases");
    students.sort((a, b) =>
        String(a.name || a.email).localeCompare(String(b.name || b.email)),
    );
    const records = await ensureRecords(
        students.map((s) => s.userId),
        ctx,
    );
    const enrolments = await ensureEnrolments(course.courseId, students, ctx);
    const sessions: any[] = await AttendanceSessionModel.find({
        domain: ctx.subdomain._id,
        courseId: course.courseId,
    }).sort({ date: 1, createdAt: 1 });
    const marks: any[] = await AttendanceMarkModel.find({
        domain: ctx.subdomain._id,
        courseId: course.courseId,
    });
    const markMap = new Map<string, Record<string, string>>();
    for (const mark of marks) {
        const row = markMap.get(mark.userId) ?? {};
        row[mark.sessionId] = mark.status;
        markMap.set(mark.userId, row);
    }
    return {
        courseTitle: course.title,
        attendanceVisible: !course.hideAttendance,
        sessions: sessions.map((s) => ({
            sessionId: s.sessionId,
            title: s.title,
            date: s.date ?? "",
        })),
        students: students.map((s) => {
            const record = records.get(s.userId);
            return {
                userId: s.userId,
                name: s.name || "",
                email: s.email,
                active: s.active !== false,
                picture:
                    (record?.photo as any)?.thumbnail ||
                    (record?.photo as any)?.file ||
                    s.avatar?.thumbnail ||
                    s.avatar?.file ||
                    "",
                hasStaffPhoto: !!(record?.photo as any)?.mediaId,
                enrolment: presentEnrolment(enrolments.get(s.userId)),
                studentNumber: record?.studentNumber ?? "",
                phone: record?.phone ?? "",
                notes: record?.notes ?? "",
                attendance: markMap.get(s.userId) ?? {},
            };
        }),
    };
};

export const saveStudentRecord = async ({
    courseId,
    userId,
    studentNumber,
    phone,
    notes,
    ctx,
}: {
    courseId: string;
    userId: string;
    studentNumber?: string;
    phone?: string;
    notes?: string;
    ctx: GQLContext;
}) => {
    const course = await loadCourseAsStaff(courseId, ctx);
    const student: any = await UserModel.findOne({
        domain: ctx.subdomain._id,
        userId,
        "purchases.courseId": course.courseId,
    }).select("userId");
    if (!student) throw new Error(responses.item_not_found);

    const records = await ensureRecords([userId], ctx);
    const record: any = records.get(userId);
    if (studentNumber !== undefined && studentNumber !== null) {
        const number = studentNumber.trim();
        if (!number) throw new Error("A student number can't be empty.");
        if (number !== record.studentNumber) {
            const clash = await StudentRecordModel.exists({
                domain: ctx.subdomain._id,
                studentNumber: number,
                userId: { $ne: userId },
            });
            if (clash) throw new Error("Another student has that number.");
            record.studentNumber = number;
        }
    }
    if (phone !== undefined && phone !== null) record.phone = phone.trim();
    if (notes !== undefined && notes !== null) record.notes = notes;
    await record.save();
    return {
        userId,
        studentNumber: record.studentNumber,
        phone: record.phone ?? "",
        notes: record.notes ?? "",
    };
};

export const addAttendanceSession = async (
    courseId: string,
    title: string,
    date: string | undefined,
    ctx: GQLContext,
) => {
    const course = await loadCourseAsStaff(courseId, ctx);
    const name = (title ?? "").trim();
    if (!name) throw new Error(responses.invalid_input);
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        throw new Error(responses.invalid_input);
    }
    const session: any = await AttendanceSessionModel.create({
        domain: ctx.subdomain._id,
        courseId: course.courseId,
        title: name,
        date: date || undefined,
    });
    return {
        sessionId: session.sessionId,
        title: session.title,
        date: session.date ?? "",
    };
};

export const deleteAttendanceSession = async (
    courseId: string,
    sessionId: string,
    ctx: GQLContext,
) => {
    const course = await loadCourseAsStaff(courseId, ctx);
    await AttendanceSessionModel.deleteOne({
        domain: ctx.subdomain._id,
        courseId: course.courseId,
        sessionId,
    });
    await AttendanceMarkModel.deleteMany({
        domain: ctx.subdomain._id,
        courseId: course.courseId,
        sessionId,
    });
    return true;
};

/** entries: [{ userId, status }]; an empty status clears the mark. */
export const markAttendance = async (
    courseId: string,
    sessionId: string,
    entriesJson: string,
    ctx: GQLContext,
) => {
    const course = await loadCourseAsStaff(courseId, ctx);
    const session = await AttendanceSessionModel.exists({
        domain: ctx.subdomain._id,
        courseId: course.courseId,
        sessionId,
    });
    if (!session) throw new Error(responses.item_not_found);

    const entries = JSON.parse(entriesJson);
    if (!Array.isArray(entries)) throw new Error(responses.invalid_input);

    const enrolled: any[] = await UserModel.find({
        domain: ctx.subdomain._id,
        "purchases.courseId": course.courseId,
    }).select("userId");
    const allowed = new Set(enrolled.map((u) => u.userId));

    for (const entry of entries) {
        const userId = String(entry?.userId ?? "");
        if (!allowed.has(userId)) continue;
        const status = String(entry?.status ?? "");
        const key = { domain: ctx.subdomain._id, sessionId, userId };
        if (!status) {
            await AttendanceMarkModel.deleteOne(key);
        } else if (STATUSES.includes(status as AttendanceStatus)) {
            await AttendanceMarkModel.updateOne(
                key,
                {
                    $set: {
                        courseId: course.courseId,
                        status,
                        markedBy: ctx.user.userId,
                    },
                },
                { upsert: true },
            );
        }
    }
    return true;
};

/** Staff change a student's enrolment status or dates; every change is kept in its history. */
export const saveEnrolment = async ({
    courseId,
    userId,
    status,
    enrolledAt,
    startDate,
    endDate,
    statusDate,
    reason,
    notes,
    ctx,
}: {
    courseId: string;
    userId: string;
    status?: string;
    enrolledAt?: string;
    startDate?: string;
    endDate?: string;
    statusDate?: string;
    reason?: string;
    notes?: string;
    ctx: GQLContext;
}) => {
    const course = await loadCourseAsStaff(courseId, ctx);
    const student: any = await UserModel.findOne({
        domain: ctx.subdomain._id,
        userId,
        "purchases.courseId": course.courseId,
    }).select("userId purchases");
    if (!student) throw new Error(responses.item_not_found);
    const all = await ensureEnrolments(course.courseId, [student], ctx);
    const record: any = all.get(userId);

    const isDate = (v?: string | null) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v);
    for (const v of [enrolledAt, startDate, endDate, statusDate]) {
        if (!isDate(v)) throw new Error(responses.invalid_input);
    }
    if (status && !ENROLMENT_STATUSES.includes(status as EnrolmentStatus)) {
        throw new Error(responses.invalid_input);
    }

    const changes: string[] = [];
    const set = (label: string, key: string, next: string | undefined | null) => {
        if (next === undefined || next === null) return;
        const before = record[key] ?? "";
        if (before !== next) {
            changes.push(`${label}: ${before || "(none)"} → ${next || "(none)"}`);
            record[key] = next;
        }
    };
    set("status", "status", status);
    set("start date", "startDate", startDate);
    set("end date", "endDate", endDate);
    set("status date", "statusDate", statusDate);
    set("reason", "reason", reason);
    set("notes", "notes", notes);
    if (enrolledAt) {
        const before = day(record.enrolledAt);
        if (before !== enrolledAt) {
            changes.push(`enrolled on: ${before} → ${enrolledAt}`);
            record.enrolledAt = new Date(`${enrolledAt}T00:00:00.000Z`);
            record.dateSource = "staff";
        }
    }
    if (changes.length) {
        record.history.push({
            at: new Date(),
            by: ctx.user.userId,
            byName: ctx.user.name || ctx.user.email,
            change: changes.join("; "),
        });
        await record.save();
    }
    return presentEnrolment(record);
};

/** Staff set (or clear) the picture shown for a student. */
export const setStudentPhoto = async (
    courseId: string,
    userId: string,
    mediaJson: string | undefined,
    ctx: GQLContext,
) => {
    const course = await loadCourseAsStaff(courseId, ctx);
    const student: any = await UserModel.findOne({
        domain: ctx.subdomain._id,
        userId,
        "purchases.courseId": course.courseId,
    }).select("userId avatar");
    if (!student) throw new Error(responses.item_not_found);
    const records = await ensureRecords([userId], ctx);
    const record: any = records.get(userId);

    const media = mediaJson ? JSON.parse(mediaJson) : null;
    record.photo = media?.mediaId ? await sealMedia(media.mediaId) : undefined;
    record.markModified("photo");
    await record.save();
    const photo: any = record.photo;
    return {
        userId,
        picture:
            photo?.thumbnail ||
            photo?.file ||
            student.avatar?.thumbnail ||
            student.avatar?.file ||
            "",
        hasStaffPhoto: !!photo?.mediaId,
    };
};

// ---- Academic policy pages (per course, off unless switched on) ----

const cleanPages = (pages: any[]): PolicyPage[] =>
    pages
        .filter((p) => p && String(p.title ?? "").trim())
        .slice(0, 40)
        .map((p, index) => ({
            key: String(p.key || `page-${index + 1}`).slice(0, 60),
            title: String(p.title).trim().slice(0, 200),
            body: String(p.body ?? "").slice(0, 40000),
            visible: p.visible !== false,
        }));

/**
 * What a course's policy pages say. Anyone gets the visible pages of a course that has them
 * switched on; managers also get the hidden ones and the templates to start from.
 */
export const getCoursePolicies = async (courseId: string, ctx: GQLContext) => {
    const course: any = await CourseModel.findOne({
        courseId,
        domain: ctx.subdomain._id,
    });
    if (!course) throw new Error(responses.item_not_found);
    const manager = !!ctx.user && canManageCourseInContext(course, ctx);
    const doc: any = await CoursePolicyModel.findOne({
        domain: ctx.subdomain._id,
        courseId: course.courseId,
    });
    const enabled = !!doc?.enabled;
    const pages: PolicyPage[] = doc?.pages?.length
        ? doc.pages.map((p: any) => ({
              key: p.key,
              title: p.title,
              body: p.body,
              visible: p.visible,
          }))
        : manager
          ? POLICY_TEMPLATES
          : [];
    return {
        courseTitle: course.title,
        enabled,
        canEdit: manager,
        pages: manager ? pages : enabled ? pages.filter((p) => p.visible) : [],
    };
};

export const saveCoursePolicies = async (
    courseId: string,
    enabled: boolean,
    pagesJson: string,
    ctx: GQLContext,
) => {
    checkIfAuthenticated(ctx);
    const course: any = await CourseModel.findOne({
        courseId,
        domain: ctx.subdomain._id,
    });
    if (!course) throw new Error(responses.item_not_found);
    if (!canManageCourseInContext(course, ctx)) {
        throw new Error(responses.action_not_allowed);
    }
    const pages = JSON.parse(pagesJson);
    if (!Array.isArray(pages)) throw new Error(responses.invalid_input);
    await CoursePolicyModel.updateOne(
        { domain: ctx.subdomain._id, courseId: course.courseId },
        {
            $set: {
                enabled: !!enabled,
                pages: cleanPages(pages),
                updatedBy: ctx.user.userId,
            },
        },
        { upsert: true },
    );
    return getCoursePolicies(courseId, ctx);
};

export const policyTemplates = () => POLICY_TEMPLATES;

/** Staff: whether students of this course can see their own attendance (on by default). */
export const setAttendanceVisible = async (courseId: string, visible: boolean, ctx: GQLContext) => {
    const course = await loadCourseAsStaff(courseId, ctx);
    await CourseModel.updateOne(
        { _id: course._id },
        visible ? { $unset: { hideAttendance: 1 } } : { $set: { hideAttendance: true } },
    );
    return { courseId: course.courseId, attendanceVisible: !!visible };
};

/** Share of marked meetings attended (present or late); excused ones and unmarked ones do not count. */
function attendedPercent(statuses: (string | undefined)[]) {
    let counted = 0;
    let attended = 0;
    for (const status of statuses) {
        if (!status || status === "excused") continue;
        counted++;
        if (status === "present" || status === "late") attended++;
    }
    return counted ? Math.round((attended / counted) * 100) : null;
}

/**
 * A student's own attendance, for the courses they are in that have meetings and have not hidden attendance.
 * Only their own records are ever returned.
 */
export const getMyAttendance = async (ctx: GQLContext) => {
    checkIfAuthenticated(ctx);
    const me: any = await UserModel.findOne({ domain: ctx.subdomain._id, userId: ctx.user.userId }).select("purchases");
    const courseIds: string[] = (me?.purchases ?? []).map((p: any) => p.courseId).filter(Boolean);
    if (!courseIds.length) return [];
    const courses: any[] = await CourseModel.find({
        domain: ctx.subdomain._id,
        courseId: { $in: courseIds },
        hideAttendance: { $ne: true },
    }).select("courseId title kind type");
    const out: any[] = [];
    for (const course of courses.filter((c) => !isResource(c))) {
        const sessions: any[] = await AttendanceSessionModel.find({ domain: ctx.subdomain._id, courseId: course.courseId }).sort({ date: 1, createdAt: 1 });
        if (!sessions.length) continue;
        const marks: any[] = await AttendanceMarkModel.find({ domain: ctx.subdomain._id, courseId: course.courseId, userId: ctx.user.userId });
        const byId = new Map(marks.map((m) => [m.sessionId, m.status as string]));
        const rows = sessions.map((s) => ({ title: s.title, date: s.date ?? "", status: byId.get(s.sessionId) ?? "" }));
        const count = (status: string) => rows.filter((r) => r.status === status).length;
        out.push({
            courseId: course.courseId,
            courseTitle: course.title,
            sessions: rows,
            percent: attendedPercent(rows.map((r) => r.status)),
            present: count("present"),
            late: count("late"),
            absent: count("absent"),
            excused: count("excused"),
            notMarked: rows.filter((r) => !r.status).length,
        });
    }
    return out;
};
