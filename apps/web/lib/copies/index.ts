/**
 * Personal copies: when the owner has switched them on (Records page), each person gets their own copy of a file or of a
 * lesson's words, made by the site's file finisher (./finisher). Here: who has which copy, and passing files on. A file the
 * finisher says it cannot do is given as it is, and the register says why; when the finisher does not answer, nothing is given
 * and the person is asked to try again (NotReady).
 */
import { randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import type { IncomingMessage } from "node:http";
import mongoose from "mongoose";
import CopyModel, { CopyRecord } from "@/models/Copy";
import MembershipModel from "@/models/Membership";
import InvoiceModel from "@/models/Invoice";
import { getProtection } from "@/lib/protection";
import { getMedia } from "@/graphql/media/logic";
import { error } from "@/services/logger";
import { ask, NotReady, readJson } from "./finisher";
import { CopyKind, copyKind, FileKind, isDocument } from "./kinds";

export { copyKind };
export type { CopyKind, FileKind };

const LONGEST = () => Number(process.env.FINISH_MINUTES || 25) * 60_000;
// As the finisher writes it on the copy.
const LABEL = /^[\w-]{1,40}$/;

/** The number of the order that gave this person this product, or "" if they paid nothing for it. */
export async function orderFor(
    domain: mongoose.Types.ObjectId,
    userId: string,
    courseId: string,
): Promise<string> {
    const memberships: any[] = await (MembershipModel as any)
        .find({ domain, userId, entityType: "course", entityId: courseId, status: "active" })
        .lean();
    for (const membership of memberships) {
        // A product that came with a community's plan was paid for on that membership.
        const paying = membership.isIncludedInPlan
            ? await (MembershipModel as any)
                  .findOne({
                      domain,
                      userId,
                      paymentPlanId: membership.paymentPlanId,
                      isIncludedInPlan: { $ne: true },
                      status: "active",
                  })
                  .lean()
            : membership;
        if (!paying) continue;
        const invoice: any = await (InvoiceModel as any)
            .findOne({
                domain,
                membershipId: paying.membershipId,
                membershipSessionId: paying.sessionId,
                status: "paid",
                amount: { $gt: 0 },
                refundedAt: null,
            })
            .sort({ createdAt: 1 })
            .lean();
        if (invoice) {
            return invoice.number && invoice.number !== "issuing"
                ? invoice.number
                : invoice.invoiceId;
        }
    }
    return "";
}

export interface Asked {
    domain: any;
    user: any;
    course: any;
    lesson: any;
    // The lesson's file, as stored on it.
    media: any;
    headers: Headers;
    // A part of a file asked for again (a player seeking): not counted as another time it was opened.
    again?: boolean;
}

async function register(asked: Asked, kind: CopyKind, orderNo: string) {
    const domain = asked.domain._id;
    const who = { domain, userId: asked.user.userId, mediaId: asked.media.mediaId, orderNo };
    for (let attempt = 0; attempt < 5; attempt++) {
        const had = await CopyModel.findOne(who);
        if (had) return had;
        const number = randomBytes(4).readUInt32BE(0) || 1;
        const title = asked.lesson?.title;
        try {
            return await CopyModel.create({
                ...who,
                number,
                email: asked.user.email,
                name: asked.user.name ?? "",
                courseId: asked.course.courseId,
                lessonId: asked.lesson?.lessonId ?? "",
                file: asked.media.originalFileName ?? "",
                item: [asked.course.title, title].filter(Boolean).join(" › "),
                kind,
                at: new Date(),
            });
        } catch (e: any) {
            // Made at the same moment by another request, or (very rarely) the number is taken.
            if (e?.code !== 11000) throw e;
        }
    }
    throw new Error("Could not give the copy a number.");
}

function siteOf(headers: Headers) {
    const host = headers.get("x-forwarded-host") || headers.get("host") || "";
    const local = /^(localhost|127\.|\[::1\])/.test(host);
    const protocol = headers.get("x-forwarded-proto")?.split(",")[0] || (local ? "http" : "https");
    return `${protocol}://${host}`;
}

const opened = (entry: any, set: Record<string, unknown>) =>
    CopyModel.updateOne({ _id: entry._id }, { $set: { lastAt: new Date(), ...set }, $inc: { times: 1 } });

/** Whether there is anything a person could copy the words of. */
const hasWords = (lesson: any) =>
    (isDocument(lesson.content) && JSON.stringify(lesson.content).includes('"text":')) ||
    (typeof lesson.transcript === "string" && !!lesson.transcript.trim());

/**
 * This person's copy of a lesson's written words: put in place on the lesson object that is about to be sent (never into what
 * is stored).
 */
export async function personalWords(asked: Omit<Asked, "media">): Promise<void> {
    const { lesson } = asked;
    if (!hasWords(lesson)) return;
    const domain = asked.domain._id;
    const orderNo = await orderFor(domain, asked.user.userId, asked.course.courseId);
    const mediaId = `text:${lesson.lessonId}`;
    const had = await CopyModel.findOne({ domain, userId: asked.user.userId, mediaId, orderNo });
    const words = async (number: number) => {
        const response = await ask("/words", {
            type: "application/json",
            body: Buffer.from(JSON.stringify({ content: isDocument(lesson.content) ? lesson.content : null, transcript: lesson.transcript ?? null, number })),
        });
        if (response.statusCode !== 200) {
            response.destroy();
            throw new NotReady(`it answered ${response.statusCode}`);
        }
        const made = await readJson(response);
        const nothing = !Object.keys(made).length;
        if (
            !nothing &&
            (!LABEL.test(made.label) ||
                (made.content !== undefined && !isDocument(made.content)) ||
                (made.transcript !== undefined && typeof made.transcript !== "string"))
        ) {
            throw new NotReady("its answer makes no sense");
        }
        return nothing ? null : made;
    };
    // A lesson with nothing to finish is not put in the register.
    if (!had && !(await words(1))) return;
    const entry = had ?? (await register({ ...asked, media: { mediaId } }, "text", orderNo));
    const made = await words(entry.number);
    if (!made) return;
    if (made.content) lesson.content = made.content;
    if (made.transcript !== undefined) lesson.transcript = made.transcript;
    await opened(entry, { code: made.label });
}

export interface PersonalCopy {
    // The copy as it arrives, or the part of it that was asked for (`status` 206, `contentRange`); nothing for 416.
    stream: IncomingMessage;
    status: 200 | 206 | 416;
    size: number;
    contentRange: string;
    type: string;
    // When the copy is another kind of file than the original.
    ext: string;
    code: string;
    kind: FileKind;
}

/** This person's copy of this file, or null if it is to be given as it is. Throws NotReady when it can't be made just now. */
export async function personalCopy(asked: Asked): Promise<PersonalCopy | null> {
    const domain = asked.domain._id;
    if (!(await getProtection(domain)).markCopies) return null;
    const kind = copyKind(asked.media);
    if (!kind) return null;
    try {
        const orderNo = await orderFor(domain, asked.user.userId, asked.course.courseId);
        const entry: any = await register(asked, kind, orderNo);
        const settings = asked.domain.settings ?? {};
        const lesson = asked.lesson?.title;
        const details = {
            site: String(domain),
            file: asked.media.mediaId,
            kind,
            number: entry.number,
            owner: settings.businessName || settings.title || asked.domain.name,
            work: (lesson && lesson !== asked.course.title ? `${asked.course.title}: ${lesson}` : asked.course.title).slice(0, 1000),
            termsUrl: `${siteOf(asked.headers)}/p/terms`,
            // Only for bought copies.
            line: orderNo ? `Licensed to ${asked.user.name || asked.user.email}, order ${orderNo}`.slice(0, 500) : "",
            name: String(asked.media.originalFileName ?? "").slice(-300),
            type: asked.media.mimeType ?? "",
            size: Number(asked.media.size) || 0,
        };
        const range = kind === "audio" || kind === "video" ? asked.headers.get("range") : null;
        let answer = await ask("/file", { details, range });
        if (answer.statusCode === 409) {
            answer.resume();
            const media: any = await getMedia(asked.media);
            const response = media?.file ? await fetch(media.file) : null;
            if (!response?.ok || !response.body) throw new NotReady("the original could not be fetched");
            answer = await ask("/file", { details, range, body: (Readable as any).fromWeb(response.body as any), wait: LONGEST() });
        }
        if (answer.statusCode === 422) {
            const why = String((await readJson(answer)).reason || "").slice(0, 300) || "The finisher could not do this file.";
            error(`A file was given as it is: ${why}`, { file: asked.media.originalFileName });
            await CopyModel.updateOne({ _id: entry._id }, { $set: { lastAt: new Date(), problem: why } });
            return null;
        }
        const head = answer.headers;
        const code = String(head["x-label"] ?? "");
        const size = Number(head["content-length"] ?? 0);
        const ext = String(head["x-ending"] ?? "");
        if (![200, 206, 416].includes(answer.statusCode!) || !LABEL.test(code) || (answer.statusCode !== 416 && !size) || !/^[a-z0-9]{0,8}$/.test(ext)) {
            answer.destroy();
            throw new NotReady(`it answered ${answer.statusCode}`);
        }
        if (!asked.again) await opened(entry, { problem: "", code });
        return {
            stream: answer,
            status: answer.statusCode as 200 | 206 | 416,
            size,
            contentRange: String(head["content-range"] ?? ""),
            type: String(head["content-type"] || "application/octet-stream"),
            ext,
            code,
            kind,
        };
    } catch (e: any) {
        // Never as it is because something went wrong.
        error(`A copy could not be made: ${e.message}`, { file: asked.media.originalFileName });
        throw e instanceof NotReady ? e : new NotReady(e.message);
    }
}

export interface Match {
    code: string;
    how: string[];
    copy: Omit<CopyRecord, "domain" | "number"> | null;
}

/** Which copy a found file, picture of a page, or copied words came from, as the finisher recognises it. */
export async function findCopies(
    domain: mongoose.Types.ObjectId,
    input: { file?: Blob; original?: Blob; text?: string },
): Promise<{ matches: Match[]; notes: string[] }> {
    const form = new FormData();
    if (input.file) form.set("file", input.file);
    if (input.original) form.set("original", input.original);
    if (input.text?.trim()) form.set("text", input.text.slice(0, 2_000_000));
    form.set("numbers", JSON.stringify((await CopyModel.find({ domain }).select("number").lean()).map((c: any) => c.number)));
    const body = new Response(form);
    const response = await ask("/find", {
        type: body.headers.get("content-type")!,
        body: (Readable as any).fromWeb(body.body as any),
        wait: LONGEST(),
    });
    if (response.statusCode !== 200) {
        response.destroy();
        throw new NotReady(`it answered ${response.statusCode}`);
    }
    const answer = await readJson(response);
    if (!Array.isArray(answer.found)) throw new NotReady("its answer makes no sense");
    const matches: Match[] = [];
    for (const found of answer.found) {
        const copy: any = await CopyModel.findOne({ domain, number: Number(found?.number) || 0 }).select("-_id -__v -domain -number").lean();
        matches.push({ code: String(copy?.code || found?.code || ""), how: Array.isArray(found?.how) ? found.how.map(String) : [], copy });
    }
    return { matches, notes: Array.isArray(answer.notes) ? answer.notes.map(String) : [] };
}
