import { NextRequest } from "next/server";
import archiver from "archiver";
import { PassThrough, Readable } from "node:stream";
import path from "node:path";
import { auth } from "@/auth";
import DomainModel, { Domain } from "@models/Domain";
import UserModel from "@models/User";
import CourseModel from "@models/Course";
import { isEnrolled } from "@/ui-lib/utils";
import { getMedia } from "@/graphql/media/logic";
import { getGroupedLessons } from "@/graphql/lessons/helpers";
import { checkPermission } from "@courselit/utils";
import constants from "@/config/constants";
import { error } from "@/services/logger";
import { fromHeaders, recordAccess } from "@/lib/access-records";

const { permissions } = constants;

/** A name that is safe inside a zip and on any computer. */
const safeName = (value: string) =>
    value
        .replace(/[\\/:*?"<>|\u0000-\u001F]/g, "_")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 120) || "untitled";

/**
 * GET: the whole album as one zip, with the tracks inside a folder named after
 * the album ("Album/01 - Track.mp3"). Only for people who own the album, and only
 * when the album's "offer the whole album as a download" setting is on.
 */
export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ courseId: string }> },
) {
    const { courseId } = await params;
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

    const course: any = await CourseModel.findOne({
        domain: domain._id,
        courseId,
    });
    if (!course) {
        return Response.json({ message: "Not found" }, { status: 404 });
    }

    const preview = req.nextUrl.searchParams.get("preview") === "true";
    const canPreview =
        preview &&
        (course.creatorId === user.userId ||
            checkPermission(user.permissions, [permissions.manageAnyCourse]));
    if (!canPreview && !isEnrolled(courseId, user)) {
        return Response.json({ message: "Enrollment required" }, { status: 403 });
    }
    if (!course.details?.allowAlbumDownload) {
        return Response.json(
            { message: "The whole album is not offered as a download." },
            { status: 403 },
        );
    }

    const lessons: any[] = (
        await getGroupedLessons(courseId, domain._id, !canPreview)
    ).filter((lesson) => lesson.type === "audio" && lesson.media?.mediaId);
    if (lessons.length === 0) {
        return Response.json({ message: "No tracks to download." }, { status: 404 });
    }

    await recordAccess({
        ...fromHeaders(req.headers),
        domain: domain._id as any,
        userId: user.userId,
        email: user.email,
        kind: "album",
        courseId,
        file: `Whole album, ${lessons.length} tracks`,
    });

    const folder = safeName(course.title);
    const archive = archiver("zip", { zlib: { level: 0 } });
    const out = new PassThrough();
    archive.on("error", (err: any) => {
        error(err.message, { fileName: __filename, stack: err.stack });
        out.destroy(err);
    });
    archive.pipe(out);

    // Fill the zip one track at a time without holding the album in memory.
    (async () => {
        try {
            let number = 0;
            for (const lesson of lessons) {
                number++;
                const media: any = await getMedia(lesson.media);
                if (!media?.file) continue;
                const response = await fetch(media.file);
                if (!response.ok || !response.body) continue;
                const extension =
                    path.extname(lesson.media.originalFileName || "") || ".mp3";
                const name = `${folder}/${String(number).padStart(2, "0")} - ${safeName(lesson.title)}${extension}`;
                archive.append((Readable as any).fromWeb(response.body as any), { name });
                // Wait for this entry before starting the next fetch.
                await new Promise<void>((resolve) =>
                    archive.once("entry", () => resolve()),
                );
            }
            await archive.finalize();
        } catch (err: any) {
            error(err.message, { fileName: __filename, stack: err.stack });
            archive.abort();
        }
    })();

    const fileName = `${folder}.zip`;
    const ascii = fileName.replace(/[^\x20-\x7e]/g, "_");
    return new Response((Readable as any).toWeb(out) as any, {
        headers: {
            "Content-Type": "application/zip",
            "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        },
    });
}
