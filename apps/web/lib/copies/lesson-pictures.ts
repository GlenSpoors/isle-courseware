/**
 * The pictures inside a lesson's text or slide show. A learner is sent to their own copy of each
 * (/api/copy/<lesson>?picture=<file>) instead of to the file store.
 */
import { isDocument } from "./kinds";

// The file store's address for an uploaded picture: .../<file's id>/main.<ending>
const STORED = /\/([^/?#]+)\/main\.(jpe?g|png|webp)(?:[?#]|$)/i;

export const copyAddress = (lessonId: string, mediaId: string) =>
    `/api/copy/${encodeURIComponent(lessonId)}?picture=${encodeURIComponent(mediaId)}`;

export interface LessonPicture {
    mediaId: string;
    address: string;
    ending: string;
}

// Calls `found` for each picture, with a way to give it a new address.
function eachPicture(
    content: any,
    found: (picture: LessonPicture, move: (to: string) => void) => void,
) {
    const offer = (holder: any, key: string, id?: string) => {
        const address = holder?.[key];
        if (typeof address !== "string") return;
        const stored = STORED.exec(address);
        if (!stored) return;
        found(
            { mediaId: id || stored[1], address, ending: stored[2].toLowerCase() },
            (to) => (holder[key] = to),
        );
    };
    if (isDocument(content)) {
        const walk = (node: any, depth: number) => {
            if (!node || depth > 40) return;
            if (node.type === "image") offer(node.attrs, "src");
            for (const child of node.content ?? []) walk(child, depth + 1);
        };
        walk(content, 0);
    } else if (Array.isArray(content?.items)) {
        for (const item of content.items) {
            if (item?.kind === "image") offer(item, "file", item.mediaId);
        }
    }
}

/** The content with each picture's address changed to the copy's, or null if it has none. */
export function personalPictureLinks(content: unknown, lessonId: string): any | null {
    if (!content || typeof content !== "object") return null;
    const copy = JSON.parse(JSON.stringify(content));
    let moved = 0;
    eachPicture(copy, (picture, move) => {
        move(copyAddress(lessonId, picture.mediaId));
        moved++;
    });
    return moved ? copy : null;
}

/** The picture of this lesson that has this id, as the lesson stores it. */
export function pictureIn(content: unknown, mediaId: string): LessonPicture | null {
    let match: LessonPicture | null = null;
    if (content && typeof content === "object") {
        eachPicture(content, (picture) => {
            if (!match && picture.mediaId === mediaId) match = picture;
        });
    }
    return match;
}
