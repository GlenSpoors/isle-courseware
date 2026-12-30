import { NextRequest } from "next/server";
import { Readable } from "node:stream";
import { auth } from "@/auth";
import DomainModel, { Domain } from "@models/Domain";
import UserModel from "@models/User";
import LessonModel from "@models/Lesson";
import CourseModel from "@models/Course";
import { isEnrolled } from "@/ui-lib/utils";
import { getMedia } from "@/graphql/media/logic";
import { checkPermission } from "@courselit/utils";
import constants from "@/config/constants";
import { fromHeaders, recordAccess } from "@/lib/access-records";
import { personalCopy } from "@/lib/copies";
import { NotReady, tryAgain } from "@/lib/copies/finisher";

const { permissions } = constants;

/**
 * GET: the e-book file of a File item, for the in-page reader. The file is read
 * from private storage on the server and passed on from this same address, so the
 * browser never needs the storage address and it stays private to people who own
 * the product (or can manage it, with ?preview=true).
 */
export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ lessonId: string }> },
) {
    const { lessonId } = await params;
    const domain = await DomainModel.findOne<Domain>({
        name: req.headers.get("domain"),
    });
    if (!domain) {
        return Response.json({ message: "Domain not found" }, { status: 404 });
    }
    const session = await auth.api.getSession({ headers: req.headers });
    if (!session) {
        return Response.json({ message: "Unauthorized" }, { status: 401 });
    }
    const user: any = await UserModel.findOne({
        email: session.user?.email,
        domain: domain._id,
        active: true,
    });
    if (!user) {
        return Response.json({ message: "User not found" }, { status: 404 });
    }

    const lesson: any = await LessonModel.findOne({
        lessonId,
        domain: domain._id,
    });
    if (!lesson?.media?.mediaId || lesson.type !== "file") {
        return Response.json({ message: "Not found" }, { status: 404 });
    }
    const course: any = await CourseModel.findOne({
        domain: domain._id,
        courseId: lesson.courseId,
    });
    const canManage =
        !!course &&
        (course.creatorId === user.userId ||
            checkPermission(user.permissions, [permissions.manageAnyCourse]));
    const allowed = isEnrolled(lesson.courseId, user) || canManage;
    if (!allowed) {
        return Response.json({ message: "Enrollment required" }, { status: 403 });
    }
    if (!lesson.published && !canManage) {
        return Response.json({ message: "Not found" }, { status: 404 });
    }

    const headers = {
        "Content-Type": "application/epub+zip",
        "Cache-Control": "private, no-store",
        "Content-Disposition": "inline",
    };
    const opened = {
        ...fromHeaders(req.headers),
        domain: domain._id as any,
        userId: user.userId,
        email: user.email,
        kind: "ebook" as const,
        courseId: lesson.courseId,
        lessonId: lesson.lessonId,
    };
    // Everyone but the people who manage the product reads their own copy, when personal copies are on.
    let copy;
    try {
        copy = course && !canManage
            ? await personalCopy({
                  domain,
                  user,
                  course,
                  lesson,
                  media: lesson.media,
                  headers: req.headers,
              })
            : null;
    } catch (e: any) {
        if (e instanceof NotReady) return tryAgain();
        throw e;
    }
    if (copy) {
        await recordAccess({
            ...opened,
            file: `${lesson.media.originalFileName} (copy ${copy.code})`,
        });
        return new Response((Readable as any).toWeb(copy.stream) as any, { headers: { ...headers, "Content-Length": String(copy.size) } });
    }

    const media: any = await getMedia(lesson.media);
    if (!media?.file) {
        return Response.json({ message: "Not found" }, { status: 404 });
    }
    const upstream = await fetch(media.file);
    if (!upstream.ok || !upstream.body) {
        return Response.json({ message: "File unavailable" }, { status: 502 });
    }

    await recordAccess({ ...opened, file: lesson.media.originalFileName });

    return new Response((Readable as any).toWeb((Readable as any).fromWeb(upstream.body)), {
        headers,
    });
}
