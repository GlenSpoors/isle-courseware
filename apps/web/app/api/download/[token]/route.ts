import DomainModel, { Domain } from "@models/Domain";
import { NextRequest } from "next/server";
import DownloadLinkModel, { DownloadLink } from "@models/DownloadLink";
import { responses } from "@config/strings";
import { error } from "@/services/logger";
import { PassThrough, Readable } from "node:stream";
import archiver from "archiver";
import UserModel from "@models/User";
import {
    Progress,
    Constants,
    Media,
    type User,
    type Course,
    type Lesson,
} from "@courselit/common-models";
import CourseModel from "@models/Course";
import LessonModel from "@models/Lesson";
import { getMedia } from "@/graphql/media/logic";
import { recordActivity } from "@/lib/record-activity";
import path from "node:path";
import { throttled } from "@/lib/throttle";
import { fromHeaders, recordAccess } from "@/lib/access-records";
import { personalCopy } from "@/lib/copies";
import { finisherReady, NotReady, tryAgain } from "@/lib/copies/finisher";
import { getProtection } from "@/lib/protection";
import { Types } from "mongoose";

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ token: string }> },
) {
    const domain = await DomainModel.findOne<Domain>({
        name: req.headers.get("domain"),
    });
    if (!domain) {
        return Response.json({ message: "Domain not found" }, { status: 404 });
    }

    const { token } = await params;
    if (!token) {
        return Response.json({ message: "Missing token" }, { status: 400 });
    }
    // Making the zip is real work: one link can be used a few times an hour, not without end.
    if (throttled(`download:${token}`, 10)) {
        return Response.json(
            { message: "Too many downloads just now. Please try again later." },
            { status: 429 },
        );
    }

    const downloadLink: DownloadLink | null = await DownloadLinkModel.findOne({
        token,
        domain: domain._id,
        expiresAt: { $gt: new Date() },
    });
    if (!downloadLink) {
        return Response.json(
            { message: responses.item_not_found },
            { status: 404 },
        );
    }
    if (downloadLink.expiresAt.getTime() - Date.now() < 0) {
        await (downloadLink as any).remove();
        return Response.json(
            { message: responses.download_link_expired },
            { status: 404 },
        );
    }

    const course: Course | null = await CourseModel.findOne({
        domain: domain._id,
        courseId: downloadLink.courseId,
        published: true,
    });
    if (!course) {
        return Response.json(
            { message: responses.item_not_found },
            { status: 404 },
        );
    }

    const allLessons: Lesson[] = await LessonModel.find(
        {
            courseId: course.courseId,
            domain: domain._id,
            published: true,
        },
        {
            media: 1,
            lessonId: 1,
            courseId: 1,
            title: 1,
        },
    );

    if (allLessons.length === 0) {
        return Response.json(
            { message: responses.digital_download_no_files },
            { status: 200 },
        );
    }

    // Said now, while it can still be said; the link stays good.
    if ((await getProtection(domain._id as any)).markCopies && !(await finisherReady())) return tryAgain();

    await recordAccess({
        ...fromHeaders(req.headers),
        domain: domain._id as any,
        userId: downloadLink.userId,
        kind: "download",
        courseId: course.courseId,
        file: `Download by emailed link, ${allLessons.length} files`,
    });

    // Whose copy the files are, when personal copies are on.
    const buyer = await UserModel.findOne({
        domain: domain._id,
        userId: downloadLink.userId,
    });

    // The files go into the zip one at a time as they arrive, so a large product never sits in the program's memory.
    const archive = archiver("zip", { zlib: { level: 1 } });
    const out = new PassThrough();
    archive.on("error", (err: any) => {
        error(err.message, { fileName: __filename, stack: err.stack });
        out.destroy(err);
    });
    archive.pipe(out);

    (async () => {
        try {
            const used = new Set<string>();
            for (const lesson of allLessons) {
                try {
                    const copy = buyer
                        ? await personalCopy({
                              domain,
                              user: buyer,
                              course,
                              lesson,
                              media: lesson.media,
                              headers: req.headers,
                          })
                        : null;
                    if (copy && buyer) {
                        const name = String(lesson.media!.originalFileName);
                        await recordAccess({
                            ...fromHeaders(req.headers),
                            domain: domain._id as any,
                            userId: downloadLink.userId,
                            email: buyer.email,
                            kind: "copy",
                            courseId: course.courseId,
                            lessonId: lesson.lessonId,
                            file: `${name} (copy ${copy.code})`,
                        });
                        const packed = new Promise<void>((resolve, reject) => {
                            archive.once("entry", () => resolve());
                            copy.stream.once("close", () => copy.stream.complete || reject(new NotReady("it stopped half way")));
                        });
                        archive.append(
                            copy.stream,
                            {
                                name: freeName(
                                    copy.ext
                                        ? name.replace(/\.[^.]*$/, "") + `.${copy.ext}`
                                        : name,
                                    used,
                                ),
                            },
                        );
                        await packed;
                        continue;
                    }
                    const media = await getMedia(lesson.media);
                    if (!media || !isDownloadableMedia(media)) continue;
                    const response: any = await fetch(media.file!);
                    if (!response.ok || !response.body) {
                        throw new Error(
                            `Failed to download file: ${response.statusText}`,
                        );
                    }
                    const added = new Promise<void>((resolve) =>
                        archive.once("entry", () => resolve()),
                    );
                    archive.append(
                        (Readable as any).fromWeb(response.body),
                        { name: freeName(media.originalFileName!, used) },
                    );
                    await added;
                } catch (err: any) {
                    // The download fails as a whole, and the link can be used again: a file is never missing without a word.
                    if (err instanceof NotReady) throw err;
                    console.error(err.message);
                }
            }
            await archive.finalize();
            await recordProgress({
                courseId: downloadLink.courseId,
                userId: downloadLink.userId,
                domainId: downloadLink.domain,
            });
            downloadLink.consumed = true;
            await (downloadLink as any).save();
        } catch (err: any) {
            error(err.message, { fileName: __filename, stack: err.stack });
            archive.abort();
            out.destroy(err);
        }
    })();

    return new Response((Readable as any).toWeb(out) as any, {
        headers: {
            "Content-Type": "application/zip",
            "Content-Disposition": getContentDisposition(course.title),
        },
    });
}

/** A file's own name, numbered if another file already has it. */
function freeName(original: string, used: Set<string>) {
    let name = path.basename(original);
    if (!name || name === "." || name === "..") name = "file";
    const extension = path.extname(name);
    const stem = name.slice(0, name.length - extension.length);
    for (let n = 2; used.has(name.toLowerCase()); n++) {
        name = `${stem} (${n})${extension}`;
    }
    used.add(name.toLowerCase());
    return name;
}

function getContentDisposition(title: string) {
    const fileName = `${title}.zip`;
    const asciiFileName =
        fileName.replace(/[^\x20-\x7e]|["\\/;]/g, "_").trim() || "course.zip";
    const encodedFileName = encodeURIComponent(fileName).replace(
        /['()*]/g,
        (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
    );
    return `attachment; filename="${asciiFileName}"; filename*=UTF-8''${encodedFileName}`;
}

function isDownloadableMedia(media: Media | Partial<Media>): media is Media {
    return (
        typeof media.mediaId === "string" &&
        typeof media.originalFileName === "string" &&
        typeof media.file === "string"
    );
}

async function recordProgress({
    courseId,
    userId,
    domainId,
}: {
    courseId: string;
    userId: string;
    domainId: Types.ObjectId;
}) {
    const user: User | null = await UserModel.findOne({ userId });
    if (!user) {
        return;
    }

    const enrolledItemIndex = user.purchases.findIndex(
        (progress: Progress) => progress.courseId === courseId,
    );

    if (enrolledItemIndex === -1) {
        return;
    }

    user.purchases[enrolledItemIndex].downloaded = true;
    await (user as any).save();

    await recordActivity({
        domain: domainId,
        userId: user.userId,
        type: Constants.ActivityType.DOWNLOADED,
        entityId: courseId,
    });
}
