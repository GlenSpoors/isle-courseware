import { NextRequest } from "next/server";
import { Readable } from "node:stream";
import { auth } from "@/auth";
import DomainModel, { Domain } from "@models/Domain";
import UserModel from "@models/User";
import CourseModel from "@models/Course";
import { getLessonDetails } from "@/graphql/lessons/logic";
import { getMedia } from "@/graphql/media/logic";
import { copyKind, FileKind, personalCopy } from "@/lib/copies";
import { NotReady, tryAgain } from "@/lib/copies/finisher";
import { pictureIn } from "@/lib/copies/lesson-pictures";
import { fromHeaders, recordAccess } from "@/lib/access-records";
import { throttled } from "@/lib/throttle";
import { error } from "@/services/logger";

const refuse = (message: string, status: number) =>
    Response.json({ message }, { status });

/**
 * GET: the signed-in person's own copy of a lesson's file, or (?picture=<file id>) of a picture inside its text or slide
 * show. The lesson pages link here instead of to the file store while personal copies are on. Who may have it is decided
 * exactly as for opening the lesson.
 */
export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ lessonId: string }> },
) {
    try {
        const { lessonId } = await params;
        const domain: any = await DomainModel.findOne<Domain>({
            name: req.headers.get("domain"),
        });
        if (!domain) return refuse("Domain not found", 404);
        const session = await auth.api.getSession({ headers: req.headers });
        const user: any = session
            ? await UserModel.findOne({
                  email: session.user?.email,
                  domain: domain._id,
                  active: true,
              })
            : null;
        if (!user) return refuse("Sign in first.", 401);
        const wanted = req.nextUrl.searchParams.get("picture");
        // A page of pictures asks many times over.
        // A player asks for a file in many parts as it plays and seeks.
        const range = req.headers.get("range");
        if (throttled(wanted || range ? `copy-picture:${user.userId}` : `copy:${user.userId}`, wanted || range ? 3000 : 300)) {
            return refuse("Too many just now. Please try again later.", 429);
        }

        let lesson: any;
        try {
            lesson = await getLessonDetails(lessonId, {
                subdomain: domain,
                user,
            } as any);
        } catch (e: any) {
            return refuse(e.message, 403);
        }
        let media: any = lesson.media;
        if (wanted) {
            const picture = pictureIn(lesson.content, wanted);
            if (!picture) return refuse("Not found", 404);
            const stored: any = await getMedia({ mediaId: wanted, access: "private" } as any).catch(() => null);
            // A picture that is not in the file store is shown from where it is.
            if (!stored?.file) return Response.redirect(new URL(picture.address, req.url), 302);
            media = {
                mediaId: wanted,
                originalFileName: stored.originalFileName || `picture.${picture.ending}`,
                mimeType: stored.mimeType,
                size: stored.size,
                file: stored.file,
                access: "public",
            };
        }
        const kind = copyKind(media);
        if (!kind) return refuse("Not found", 404);
        const course: any = await CourseModel.findOne({
            domain: domain._id,
            courseId: lesson.courseId,
        });
        if (!course) return refuse("Not found", 404);

        // Only the first part of a sound is counted as it being opened.
        const again = !!range && !/^bytes=0-/.test(range);
        const copy = await personalCopy({
            domain,
            user,
            course,
            lesson,
            media,
            headers: req.headers,
            again,
        });
        if (copy?.status === 416) {
            copy.stream.destroy();
            return new Response(null, { status: 416, headers: { "Content-Range": copy.contentRange } });
        }
        let body: any = copy ? (Readable as any).toWeb(copy.stream) : null;
        if (!copy && (kind === "audio" || kind === "video")) {
            // Given as it is (too large, say): the player is given the file's own address.
            const plain: any = await getMedia(media);
            if (!plain?.file) return refuse("File unavailable", 502);
            await recordAccess({
                ...fromHeaders(req.headers),
                domain: domain._id,
                userId: user.userId,
                email: user.email,
                kind: "copy",
                courseId: lesson.courseId,
                lessonId: lesson.lessonId,
                file: String(media.originalFileName || "file"),
            });
            return Response.redirect(plain.file, 302);
        }
        if (!copy) {
            const plain: any = await getMedia(media);
            const upstream = plain?.file ? await fetch(plain.file) : null;
            if (!upstream?.ok || !upstream.body) {
                return refuse("File unavailable", 502);
            }
            body = (Readable as any).toWeb(
                (Readable as any).fromWeb(upstream.body),
            );
        }

        const own = String(media.originalFileName || `file.${kind}`);
        const name = copy?.ext ? own.replace(/\.[^.]*$/, "") + `.${copy.ext}` : own;
        // One record each time it is opened, not for every part a player asks for.
        if (!again) {
            await recordAccess({
                ...fromHeaders(req.headers),
                domain: domain._id,
                userId: user.userId,
                email: user.email,
                kind: "copy",
                courseId: lesson.courseId,
                lessonId: lesson.lessonId,
                file: copy ? `${own} (copy ${copy.code})` : own,
            });
        }

        const plain = name.replace(/[^\x20-\x7e]|["\\/;]/g, "_");
        const played = kind === "audio" || kind === "video";
        return new Response(body, {
            status: copy?.status ?? 200,
            headers: {
                "Content-Type": copy?.type ?? contentType(kind, media),
                "Content-Disposition": `inline; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
                ...(copy ? { "Content-Length": String(copy.size) } : {}),
                ...(played ? { "Accept-Ranges": "bytes" } : {}),
                ...(copy?.contentRange ? { "Content-Range": copy.contentRange } : {}),
                // Pictures in a page and parts of a sound are asked for again and again; each person's browser may keep theirs a while.
                "Cache-Control": wanted ? "private, max-age=3600" : played ? "private, max-age=600" : "private, no-store",
            },
        });
    } catch (e: any) {
        if (e instanceof NotReady) return tryAgain();
        error(`Could not give a copy: ${e.message}`, { stack: e.stack });
        return refuse("Something went wrong.", 500);
    }
}

/** What to call a file that is given as it is. */
function contentType(kind: FileKind, media: any): string {
    if (kind === "pdf") return "application/pdf";
    if (kind === "epub") return "application/epub+zip";
    if (/^image\/(jpeg|png|webp)$/.test(media?.mimeType ?? "")) return media.mimeType;
    const ending = /\.(png|webp)$/i.exec(media?.originalFileName ?? "")?.[1];
    return ending ? `image/${ending.toLowerCase()}` : "image/jpeg";
}
