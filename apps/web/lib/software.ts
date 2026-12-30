import mongoose from "mongoose";
import { deleteMedia, getMedia, sealMedia } from "@/services/medialit";
import { deleteTool, toolExists, toolToken } from "@/lib/hosted-tool";

const MAX_KEPT_VERSIONS = 10;

export interface HostedVersion {
    toolId: string;
    entry: string;
    fileCount: number;
    // The version label the owner gave it, and when it was uploaded.
    version?: string;
    at: string;
}

export interface SoftwareContent {
    // file: a download kept here; page: a web page run in a sandbox; repo: a link to a repository.
    mode: "file" | "page" | "repo" | "hosted";
    // Address of the page or repository (modes page and repo).
    url?: string;
    version?: string;
    // Version notes, plain text.
    notes?: string;
    // The uploaded file (mode file).
    mediaId?: string;
    file?: string;
    fileName?: string;
    sealed?: boolean;
    // private (default): only people who own the product get a short-lived link, made
    // when they open the item. public: a permanent address anyone with it can use.
    access?: "public" | "private";
    // hosted: an HTML file or zip kept here (lib/hosted-tool.ts). toolId is the version in use;
    // versions keeps the older ones so one can be brought back.
    toolId?: string;
    entry?: string;
    fileCount?: number;
    versions?: HostedVersion[];
}

/**
 * Prepares software content for saving: a file just uploaded is sealed (made
 * permanent), and a file replaced or no longer used is deleted.
 * `previous` is the saved content before this change.
 */
export async function prepareSoftwareContent(
    contentJson: string,
    previous?: unknown,
    domain?: mongoose.Types.ObjectId,
): Promise<SoftwareContent> {
    const parsed = contentJson ? JSON.parse(contentJson) : {};
    const before = (previous ?? {}) as Partial<SoftwareContent>;
    const mode: SoftwareContent["mode"] = ["file", "page", "repo", "hosted"].includes(
        parsed?.mode,
    )
        ? parsed.mode
        : "file";
    const next: SoftwareContent = {
        mode,
        version: String(parsed?.version ?? "").slice(0, 100),
        notes: String(parsed?.notes ?? "").slice(0, 20000),
    };

    if (mode === "file" && parsed?.mediaId) {
        next.mediaId = parsed.mediaId;
        next.fileName = parsed.fileName;
        // Files added before this change are public and stay so; new ones are private.
        next.access =
            before.mediaId === parsed.mediaId
                ? (before.access ?? "public")
                : parsed.access === "public"
                  ? "public"
                  : "private";
        if (before.mediaId === parsed.mediaId && before.sealed) {
            next.sealed = true;
            if (next.access === "public") next.file = before.file;
        } else {
            const media = await sealMedia(parsed.mediaId);
            next.sealed = !!media;
            if (next.access === "public") next.file = media?.file ?? parsed.file;
        }
    } else if (mode === "hosted") {
        // The tool in use must be a version already kept for this lesson, or a fresh upload.
        const kept = [...(before.versions ?? [])];
        const wanted = String(parsed?.toolId ?? "");
        const known = kept.find((v) => v.toolId === wanted);
        if (wanted && !known && domain && (await toolExists(domain, wanted))) {
            kept.push({
                toolId: wanted,
                entry: String(parsed?.entry || "index.html").slice(0, 300),
                fileCount: Number(parsed?.fileCount) || 0,
                version: next.version,
                at: new Date().toISOString(),
            });
        }
        const current = kept.find((v) => v.toolId === wanted);
        if (current) {
            next.toolId = current.toolId;
            next.entry = current.entry;
            next.fileCount = current.fileCount;
            // The label typed now belongs to the version in use.
            current.version = next.version || current.version;
        }
        // Keep the newest few; the ones dropped are deleted.
        const keep = kept.slice(-MAX_KEPT_VERSIONS);
        const dropped = kept.filter((v) => !keep.includes(v) && v.toolId !== next.toolId);
        next.versions = keep;
        for (const v of dropped) await deleteTool(v.toolId);
    } else if (mode !== "file") {
        const url = String(parsed?.url ?? "").trim();
        // Only web addresses: no javascript: or data: links.
        next.url = /^https?:\/\//i.test(url) ? url : "";
    }

    // Switching away from a hosted tool, or to nothing, leaves its versions in place only while
    // the lesson is still hosted; otherwise they are cleaned up.
    if (mode !== "hosted" && before.mode === "hosted") {
        for (const v of before.versions ?? []) await deleteTool(v.toolId);
    }
    if (before.mediaId && before.mediaId !== next.mediaId) {
        await deleteMedia(before.mediaId).catch(() => undefined);
    }
    return next;
}

/**
 * The content to hand to a person who is allowed to see the lesson: a private
 * file gets a short-lived link made now.
 */
export async function resolveSoftwareContent(
    content: unknown,
    userId?: string,
) {
    const value = (content ?? {}) as Partial<SoftwareContent>;
    if (value.mode === "file" && value.mediaId && value.access === "private") {
        const media = await getMedia(value.mediaId).catch(() => undefined);
        return { ...value, file: media?.file };
    }
    if (value.mode === "hosted" && value.toolId && value.entry) {
        // A short-lived link to the page; the viewer shows it in a sandboxed frame.
        const path = value.entry.split("/").map(encodeURIComponent).join("/");
        return {
            ...value,
            url: `/api/tools/${toolToken(value.toolId, undefined, userId)}/${path}`,
        };
    }
    return value;
}

/** Deletes the file of a software lesson (when the lesson is deleted). */
export async function deleteSoftwareMedia(content: unknown) {
    const id = (content as Partial<SoftwareContent>)?.mediaId;
    if (id) {
        await deleteMedia(id).catch(() => undefined);
    }
    for (const v of (content as Partial<SoftwareContent>)?.versions ?? []) {
        await deleteTool(v.toolId).catch(() => undefined);
    }
}
