/**
 * The site's file finisher: a separate program, not part of Isle Courseware, that is given a file with the details of the person it is
 * for and answers with that person's copy of it. What it does to the file is its own business. README.md ("Personal copies") has
 * what it is asked and must answer. FINISH_PROGRAM is its address, FINISH_KEY the key both have; without them every file is
 * given as it is.
 */
import http from "node:http";
import https from "node:https";
import { Readable } from "node:stream";

/** No answer, a refusal or nonsense: nothing is handed out, and it may be tried again. */
export class NotReady extends Error {
    constructor(why: string) {
        super(why);
        this.name = "NotReady";
        // Also where the code is made for older engines, which lose it.
        Object.setPrototypeOf(this, NotReady.prototype);
    }
}
export const TRY_AGAIN = "Your copy can't be made just now. Please try again in a few minutes.";
export const tryAgain = () =>
    new Response(TRY_AGAIN, {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "120" },
    });

export const hasFinisher = () => !!process.env.FINISH_PROGRAM;
/** Making a copy of a long video takes a while. */
const LONGEST = () => Number(process.env.FINISH_MINUTES || 25) * 60_000;
const QUICK = 10_000;

interface Ask {
    details?: Record<string, unknown>;
    body?: Readable | Buffer;
    type?: string;
    range?: string | null;
    wait?: number;
}

/** Asks the finisher; resolves with its answer as it starts to arrive. */
export function ask(path: string, { details, body, type, range, wait = QUICK }: Ask = {}): Promise<http.IncomingMessage> {
    return new Promise((resolve, reject) => {
        let url: URL;
        try {
            url = new URL(path, process.env.FINISH_PROGRAM);
        } catch {
            return reject(new NotReady("FINISH_PROGRAM is not set"));
        }
        const length = body instanceof Readable ? undefined : (body?.length ?? 0);
        const request = (url.protocol === "https:" ? https : http).request(url, {
            method: path === "/health" ? "GET" : "POST",
            headers: {
                Authorization: `Bearer ${process.env.FINISH_KEY ?? ""}`,
                ...(details ? { "X-Details": Buffer.from(JSON.stringify(details)).toString("base64url") } : {}),
                ...(type ? { "Content-Type": type } : {}),
                ...(range ? { Range: range } : {}),
                ...(length === undefined ? {} : { "Content-Length": length }),
            },
        });
        let answered = false;
        const stop = (why: string) => {
            if (body instanceof Readable) body.destroy();
            request.destroy();
            if (!answered) reject(new NotReady(why));
        };
        const timer = setTimeout(() => stop("no answer in time"), wait);
        request.on("response", (response) => {
            answered = true;
            clearTimeout(timer);
            // It may refuse before the whole file is sent.
            if (body instanceof Readable && !body.readableEnded) {
                body.unpipe(request);
                body.destroy();
            }
            resolve(response);
        });
        request.on("error", (e) => {
            clearTimeout(timer);
            stop(e.message);
        });
        if (body instanceof Readable) {
            // Nothing half sent is ever finished.
            body.on("error", (e) => stop(`the original stopped: ${e.message}`));
            body.pipe(request);
        } else request.end(body);
    });
}

/** The whole of a short answer. */
export async function readJson(response: http.IncomingMessage, wait = QUICK): Promise<any> {
    const parts: Buffer[] = [];
    let size = 0;
    const timer = setTimeout(() => response.destroy(new Error("too slow")), wait);
    try {
        for await (const part of response) {
            size += part.length;
            if (size > 40_000_000) throw new Error("too long");
            parts.push(part);
        }
        const value = JSON.parse(Buffer.concat(parts as any).toString("utf8"));
        if (!value || typeof value !== "object") throw new Error("nonsense");
        return value;
    } catch (e: any) {
        response.destroy();
        throw new NotReady(`its answer could not be read: ${e.message}`);
    } finally {
        clearTimeout(timer);
    }
}

/** Whether it answers and takes the key. */
export async function finisherReady(): Promise<boolean> {
    try {
        const response = await ask("/health", { wait: 5000 });
        return response.statusCode === 200 && (await readJson(response, 5000)).ok === true;
    } catch {
        return false;
    }
}
