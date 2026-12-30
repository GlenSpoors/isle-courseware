/**
 * When a lesson is opened by someone who is to have their own copy (graphql/lessons): its file and picture links are replaced
 * by the addresses of their own copies, and its text and lyrics by their own copy of the words. The people who manage the
 * product get everything as it is, so nothing personal can be saved back by an editor.
 */
import CourseModel from "@/models/Course";
import constants from "@/config/constants";
import { checkPermission } from "@courselit/utils";
import { getProtection } from "@/lib/protection";
import { error } from "@/services/logger";
import { copyKind } from "./kinds";
import { personalWords } from "./index";
import { personalPictureLinks } from "./lesson-pictures";

export async function offerPersonalCopy(ctx: any, lesson: any) {
    if (!ctx?.user || !lesson) return;
    // A session's banner is decoration, not a work handed out.
    const file = String(lesson.type) === "unit" ? null : copyKind(lesson.media);
    if (!file && !lesson.content && !lesson.transcript) return;
    if (!(await getProtection(ctx.subdomain._id)).markCopies) return;
    const course: any = await (CourseModel as any)
        .findOne({ domain: ctx.subdomain._id, courseId: lesson.courseId })
        .select("courseId title creatorId")
        .lean();
    if (
        course?.creatorId === ctx.user.userId ||
        checkPermission(ctx.user.permissions ?? [], [constants.permissions.manageAnyCourse])
    ) {
        return;
    }
    if (!course) return;
    // Read by the media field of the lesson type.
    if (file) lesson.ownFile = `/api/copy/${encodeURIComponent(lesson.lessonId)}`;
    const pictures = personalPictureLinks(lesson.content, lesson.lessonId);
    if (pictures) lesson.content = pictures;
    try {
        await personalWords({ domain: ctx.subdomain, user: ctx.user, course, lesson, headers: new Headers() });
    } catch (e: any) {
        // The lesson opens without its words, and says so; they never go out as they are because something went wrong.
        error(`A lesson was opened without its words: ${e.message}`, {});
        lesson.content = null;
        lesson.transcript = null;
        lesson.notReady = true;
    }
}
