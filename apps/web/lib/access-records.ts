/**
 * Records who signs in and who is given paid content, when the owner has switched it on (Records page). Recording never
 * stands in the way: a failure is logged and the person carries on.
 */
import type GQLContext from "@/models/GQLContext";
import mongoose from "mongoose";
import AccessRecordModel, { AccessKind } from "@/models/AccessRecord";
import CourseModel from "@/models/Course";
import LessonModel, { type Lesson } from "@/models/Lesson";
import UserModel from "@/models/User";
import { getProtection } from "@/lib/protection";
import { visitorAddress } from "@/lib/throttle";
import { error } from "@/services/logger";

/** The same person opening the same thing from the same browser within this time is recorded once. */
export const REPEAT_MS = 10 * 60 * 1000;

export interface Opened {
    domain: mongoose.Types.ObjectId;
    userId: string;
    email?: string;
    kind: AccessKind;
    courseId?: string;
    lessonId?: string;
    file?: string;
    ip?: string;
    userAgent?: string;
}

export const fromHeaders = (headers?: Headers | null) => ({
    ip: headers ? visitorAddress(headers) : "unknown",
    userAgent: (headers?.get("user-agent") ?? "").slice(0, 400),
});

async function names(
    domain: mongoose.Types.ObjectId,
    courseId?: string,
    lessonId?: string,
) {
    const course = courseId
        ? await CourseModel
              .findOne({ domain, courseId })
              .select("title")
              .lean()
        : null;
    const lesson: Pick<Lesson, "title"> | null = lessonId
        ? await LessonModel
              .findOne({ domain, lessonId })
              .select("title")
              .lean()
        : null;
    return [course?.title, lesson?.title].filter(Boolean).join(" › ");
}

export async function recordAccess(opened: Opened) {
    try {
        if (!(await getProtection(opened.domain)).recordAccess) return;
        const same = {
            domain: opened.domain,
            userId: opened.userId,
            kind: opened.kind,
            courseId: opened.courseId ?? "",
            lessonId: opened.lessonId ?? "",
            file: (opened.file ?? "").slice(0, 500),
            ip: opened.ip ?? "",
            userAgent: (opened.userAgent ?? "").slice(0, 400),
        };
        const recent = await AccessRecordModel.exists({
            ...same,
            at: { $gte: new Date(Date.now() - REPEAT_MS) },
        });
        if (recent) return;
        let email = opened.email;
        if (!email) {
            const user = await UserModel
                .findOne({ domain: opened.domain, userId: opened.userId })
                .select("email")
                .lean();
            email = user?.email;
        }
        await AccessRecordModel.create({
            ...same,
            email: email ?? "",
            item: await names(opened.domain, same.courseId, same.lessonId),
            at: new Date(),
        });
    } catch (e: any) {
        error(`Could not record an access: ${e.message}`, {
            kind: opened.kind,
        });
    }
}

/** A signed-in person was given an item that needs enrolment: its words and short-lived file links. */
export async function noteLessonOpened(ctx: GQLContext, lesson: Lesson | null) {
    if (!ctx?.user || !lesson?.requiresEnrollment) return;
    await recordAccess({
        domain: ctx.subdomain._id,
        userId: ctx.user.userId,
        email: ctx.user.email,
        kind: "lesson",
        courseId: lesson.courseId,
        lessonId: lesson.lessonId,
        file:
            lesson.media?.originalFileName ||
            (lesson.content as { fileName?: string } | undefined)?.fileName ||
            "",
        ip: ctx.ip,
        userAgent: ctx.userAgent,
    });
}

/** `session` as the sign-in library saves it; `userId` there is the account's database id. */
export async function noteSignIn(session: { userId?: string; ipAddress?: string | null; userAgent?: string | null } | null, headers?: Headers | null) {
    try {
        const user = await UserModel
            .findById(session?.userId)
            .select("domain userId email")
            .lean();
        if (!user) return;
        const seen = fromHeaders(headers);
        await recordAccess({
            domain: user.domain,
            userId: user.userId,
            email: user.email,
            kind: "sign-in",
            ip: seen.ip !== "unknown" ? seen.ip : session?.ipAddress || "unknown",
            userAgent: seen.userAgent || session?.userAgent || "",
        });
    } catch (e: any) {
        error(`Could not record a sign-in: ${e.message}`, {});
    }
}
