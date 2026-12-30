/** What a person can be given their own copy of. */
export type FileKind = "pdf" | "epub" | "picture" | "audio" | "video";
export type CopyKind = FileKind | "text";

const AUDIO_NAME = /\.(mp3|wav|flac|m4a|aac|ogg|oga|opus|aif|aiff|wma)$/i;
const VIDEO_NAME = /\.(mp4|m4v|mov|webm)$/i;

/** The kind of a lesson's file, or null if it is always given as it is. */
export function copyKind(media: any): FileKind | null {
    if (!media?.mediaId) return null;
    const name = String(media.originalFileName ?? "");
    const type = String(media.mimeType ?? "");
    if (type === "application/pdf" || /\.pdf$/i.test(name)) return "pdf";
    if (type === "application/epub+zip" || /\.epub$/i.test(name)) return "epub";
    if (/^image\/(jpeg|png|webp)$/.test(type) || /\.(jpe?g|png|webp)$/i.test(name)) return "picture";
    if (VIDEO_NAME.test(name) || /^video\/(mp4|webm|quicktime|x-m4v)$/.test(type)) return "video";
    if (type.startsWith("audio/") || AUDIO_NAME.test(name)) return "audio";
    return null;
}

/** A text document as the editor saves it. */
export const isDocument = (content: any): boolean =>
    content?.type === "doc" && Array.isArray(content.content);
