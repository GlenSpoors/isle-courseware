import { NextRequest } from "next/server";
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdtemp, open, readFile, rm } from "node:fs/promises";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import os from "node:os";
import path from "node:path";
import { responses } from "@/config/strings";
import { UIConstants as constants } from "@courselit/common-models";
import { checkPermission } from "@courselit/utils";
import User from "@models/User";
import DomainModel, { Domain } from "@models/Domain";
import { auth } from "@/auth";
import { error } from "@/services/logger";
import { ffmpegArgs, getAudio, isWavHeader } from "@/lib/audio-settings";
import { siteHeaders } from "@/lib/large-body";
import { throttled } from "@/lib/throttle";
import connectToDatabase from "@/services/db";

/**
 * POST /api/media/to-mp3 (body: the WAV file) → the MP3, made with the owner's choices (lib/audio-settings.ts), or 204
 * when the owner has switched conversion off. Every upload in the dashboard calls it for a WAV before sending the file
 * on to the file store (useMediaLit in components-library), so only the MP3 is kept. Nothing is stored here.
 */
export const runtime = "nodejs";
const MAX_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB, a little over three hours of CD-quality stereo
const TOO_LARGE = "That WAV is over 2 GB. Please make it an MP3 first.";
const LONGEST_MS = 20 * 60_000;
// Members who post pictures may upload too: theirs a few at a time, so that nobody can fill the disk or keep the processor busy.
const AT_ONCE = 2;
let running = 0;

function run(cmd: string, args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
        const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], timeout: LONGEST_MS, killSignal: "SIGKILL" });
        let out = "", err = "";
        p.stdout.on("data", (d) => (out += d));
        p.stderr.on("data", (d) => (err += d));
        p.on("error", reject);
        p.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(err.trim() || `${cmd} stopped (${code})`))));
    });
}

export async function POST(req: NextRequest) {
    await connectToDatabase();
    const h = await siteHeaders(req);
    const domain = h ? await DomainModel.findOne<Domain>({ name: h.get("domain") }) : null;
    if (!domain) return Response.json({ message: "Domain not found" }, { status: 404 });
    const session = await auth.api.getSession({ headers: h! });
    const user = session ? await User.findOne({ email: session.user!.email, domain: domain._id, active: true }) : null;
    if (!user) return Response.json({}, { status: 401 });
    if (!checkPermission(user.permissions, [constants.permissions.manageMedia])) {
        return Response.json({ message: responses.action_not_allowed }, { status: 403 });
    }
    const choices = await getAudio(domain._id as any);
    if (!choices.convertWav) return new Response(null, { status: 204 });
    if (!req.body) return Response.json({ message: "No file was sent." }, { status: 400 });

    const { manageSite, manageCourse, manageAnyCourse } = constants.permissions;
    const limited = ![manageSite, manageCourse, manageAnyCourse].some((p) => checkPermission(user.permissions, [p]));
    if (limited && (running >= AT_ONCE || throttled(`to-mp3:${user.userId}`, 20))) {
        return Response.json({ message: "Too many sounds are being made into MP3s just now. Please try again in a few minutes." }, { status: 429 });
    }
    if (limited) running++;
    const dir = await mkdtemp(path.join(os.tmpdir(), "isle-mp3-")).catch((e) => {
        if (limited) running--;
        throw e;
    });
    const input = path.join(dir, "in.wav"), output = path.join(dir, "out.mp3");
    try {
        // write the upload to a file as it arrives (a WAV can be hundreds of megabytes)
        let size = 0;
        const count = new Transform({
            transform(part, _, next) {
                size += part.length;
                next(size > MAX_BYTES ? new Error(TOO_LARGE) : null, part);
            },
        });
        try {
            // a full disk, or an upload that stops, ends here too
            await pipeline((Readable as any).fromWeb(req.body as any), count, createWriteStream(input));
        } catch (e: any) {
            if (e.message === TOO_LARGE) return Response.json({ message: TOO_LARGE }, { status: 413 });
            throw e;
        }

        const fh = await open(input, "r");
        const { buffer: head } = await fh.read({ buffer: new Uint8Array(12), position: 0 });
        await fh.close();
        if (!isWavHeader(Buffer.from(head))) return Response.json({ message: "That is not a WAV file." }, { status: 415 });

        const rate = Number(
            (await run("ffprobe", ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=sample_rate", "-of", "csv=p=0", input])).trim(),
        );
        await run("ffmpeg", ffmpegArgs(input, output, choices, rate));
        const mp3 = await readFile(output);
        return new Response(new Uint8Array(mp3), {
            status: 200,
            headers: {
                "content-type": "audio/mpeg",
                "content-length": String(mp3.length),
                "x-mp3-quality": choices.quality,
                "cache-control": "no-store",
            },
        });
    } catch (e: any) {
        error(`WAV to MP3 failed: ${e.message}`, { stack: e.stack });
        return Response.json({ message: "The WAV could not be made into an MP3. Is the file complete?" }, { status: 500 });
    } finally {
        if (limited) running--;
        await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
}
