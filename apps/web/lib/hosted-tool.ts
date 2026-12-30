import crypto from "crypto";
import AdmZip from "adm-zip";
import mongoose from "mongoose";
import ToolFileModel from "@models/ToolFile";
import LessonModel from "@models/Lesson";

/**
 * Hosted HTML tools: a single .html file or a .zip of a small web page (HTML, scripts, styles,
 * pictures). The files are stored in MongoDB and served by /api/tools/<token>/<path>.
 *
 * Safety: the token is signed and expires, so a tool can only be opened by someone who was given
 * the link when they opened the lesson (which already checks they own the product). Every file is
 * sent with a Content-Security-Policy `sandbox` header, so the tool runs with no access to this
 * site's cookies, accounts or pages even though it is served from the same address.
 */

export const MAX_FILES = 300;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 50 * 1024 * 1024;
const TOKEN_HOURS = 6;

const TYPES: Record<string, string> = {
    html: "text/html; charset=utf-8",
    htm: "text/html; charset=utf-8",
    js: "text/javascript; charset=utf-8",
    mjs: "text/javascript; charset=utf-8",
    css: "text/css; charset=utf-8",
    json: "application/json; charset=utf-8",
    txt: "text/plain; charset=utf-8",
    svg: "image/svg+xml",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    ico: "image/x-icon",
    mp3: "audio/mpeg",
    ogg: "audio/ogg",
    wav: "audio/wav",
    mp4: "video/mp4",
    webm: "video/webm",
    woff: "font/woff",
    woff2: "font/woff2",
    ttf: "font/ttf",
    wasm: "application/wasm",
};

export function contentTypeFor(path: string): string {
    const ext = path.split(".").pop()?.toLowerCase() ?? "";
    return TYPES[ext] ?? "application/octet-stream";
}

/** A safe relative path, or null if it tries to leave the folder or is not a plain file name. */
export function cleanPath(raw: string): string | null {
    const parts = raw.replace(/\\/g, "/").split("/").filter(Boolean);
    if (!parts.length) return null;
    if (parts.some((p) => p === ".." || p === "." || p.includes("\0"))) {
        return null;
    }
    return parts.join("/");
}

export interface ExtractedTool {
    entry: string;
    files: { path: string; data: Buffer }[];
    bytes: number;
}

/** Reads an uploaded .html file or .zip into a list of safe files and finds the page to open. */
export function extractTool(fileName: string, buffer: Buffer): ExtractedTool {
    const lower = fileName.toLowerCase();
    let files: { path: string; data: Buffer }[] = [];

    if (lower.endsWith(".zip")) {
        const zip = new AdmZip(buffer);
        for (const entry of zip.getEntries()) {
            if (entry.isDirectory) continue;
            const path = cleanPath(entry.entryName);
            // Skip the Mac "resource fork" folder and dot-files.
            if (
                !path ||
                path.startsWith("__MACOSX/") ||
                path.split("/").some((p) => p.startsWith("."))
            ) {
                continue;
            }
            if (entry.header.size > MAX_FILE_BYTES) {
                throw new Error(`${path} is larger than 10 MB.`);
            }
            files.push({ path, data: entry.getData() });
            if (files.length > MAX_FILES) {
                throw new Error(`More than ${MAX_FILES} files in the zip.`);
            }
        }
        // A zip made from a folder has everything under one top folder: lift it out.
        const tops = new Set(files.map((f) => f.path.split("/")[0]));
        if (tops.size === 1 && files.every((f) => f.path.includes("/"))) {
            files = files.map((f) => ({
                path: f.path.slice(f.path.indexOf("/") + 1),
                data: f.data,
            }));
        }
    } else if (lower.endsWith(".html") || lower.endsWith(".htm")) {
        files = [{ path: "index.html", data: buffer }];
    } else {
        throw new Error("Upload a .html file or a .zip.");
    }

    if (!files.length) throw new Error("There are no files in it.");
    const bytes = files.reduce((sum, f) => sum + f.data.length, 0);
    if (bytes > MAX_TOTAL_BYTES) {
        throw new Error("The tool is larger than 50 MB in total.");
    }
    const entry =
        files.find((f) => f.path === "index.html")?.path ??
        files.find((f) => /\.html?$/i.test(f.path))?.path;
    if (!entry) throw new Error("There is no .html page in it.");
    return { entry, files, bytes };
}

export async function storeTool(
    domain: mongoose.Types.ObjectId,
    tool: ExtractedTool,
): Promise<string> {
    const toolId = crypto.randomBytes(12).toString("hex");
    await ToolFileModel.insertMany(
        tool.files.map((f) => ({
            domain,
            toolId,
            path: f.path,
            contentType: contentTypeFor(f.path),
            size: f.data.length,
            data: f.data,
        })),
    );
    return toolId;
}

export async function toolExists(
    domain: mongoose.Types.ObjectId,
    toolId: string,
): Promise<boolean> {
    return !!(await ToolFileModel.exists({ domain, toolId }));
}

/**
 * Uploads that were never saved into a lesson (someone picked a file, then left) are removed once
 * they are two days old. Called when a new tool is uploaded; cheap, and never blocks the upload.
 */
export async function sweepOrphanTools(domain: mongoose.Types.ObjectId) {
    try {
        const cutoff = new Date(Date.now() - 2 * 24 * 3600 * 1000);
        const old: string[] = await (ToolFileModel as any).distinct("toolId", {
            domain,
            createdAt: { $lt: cutoff },
        });
        if (!old.length) return;
        const used = await (LessonModel as any)
            .find(
                {
                    domain,
                    $or: [
                        { "content.toolId": { $in: old } },
                        { "content.versions.toolId": { $in: old } },
                    ],
                },
                { content: 1 },
            )
            .lean();
        const keep = new Set<string>();
        for (const lesson of used) {
            const c: any = lesson.content ?? {};
            if (c.toolId) keep.add(c.toolId);
            for (const v of c.versions ?? []) keep.add(v.toolId);
        }
        for (const id of old.filter((t) => !keep.has(t))) await deleteTool(id);
    } catch {
        /* a failed sweep is harmless; it runs again next upload */
    }
}

export async function deleteTool(toolId: string) {
    await ToolFileModel.deleteMany({ toolId });
}

function sign(toolId: string, exp: number, userId: string): string {
    const secret = process.env.AUTH_SECRET || "";
    return crypto
        .createHmac("sha256", secret)
        .update(`tool:${toolId}:${exp}${userId ? `:${userId}` : ""}`)
        .digest("hex")
        .slice(0, 32);
}

/** A link token that works for a few hours. It names who it was made for, for the access records. */
export function toolToken(
    toolId: string,
    hours = TOKEN_HOURS,
    userId = "",
): string {
    const exp = Math.floor(Date.now() / 1000) + hours * 3600;
    const who = userId ? `${userId}.` : "";
    return `${toolId}.${exp}.${who}${sign(toolId, exp, userId)}`;
}

/** The tool id if the token is genuine and not expired, else null. */
export function readToolToken(token: string): string | null {
    const parts = token.split(".");
    const [toolId, expText] = parts;
    const userId = parts.length === 4 ? parts[2] : "";
    const sig = parts.length === 3 || parts.length === 4 ? parts.at(-1) : "";
    const exp = Number(expText);
    if (!toolId || !sig || !Number.isFinite(exp)) return null;
    if (exp < Math.floor(Date.now() / 1000)) return null;
    const good = sign(toolId, exp, userId);
    if (sig.length !== good.length) return null;
    let diff = 0;
    for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ good.charCodeAt(i);
    if (diff !== 0) return null;
    return toolId;
}

/** Who a genuine token was made for, or "". Check the token with readToolToken first. */
export function toolTokenUser(token: string): string {
    const parts = token.split(".");
    return parts.length === 4 ? parts[2] : "";
}
