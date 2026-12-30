import crypto from "node:crypto";
import mongoose from "mongoose";
import LIST from "./disposable-domains";
import { HeldFormModel, SpamBlockModel } from "@/models/SpamGuard";

/**
 * The spam guard.
 *   - blocked (the owner blocked the email address, its domain or the internet address): quietly dropped;
 *   - held: a throwaway email domain, no proof of work (the website's page solves a small sum first, /api/pow), or more
 *     than three links; the owner releases or deletes it on Dashboard → Held and blocked.
 * Proof of work is ALTCHA style: SHA-256 of salt + number, the challenge signed, good for 10 minutes and one form.
 */
const DISPOSABLE = new Set(LIST.split(" "));
export const POW_MAX = 60000;
const POW_TTL = 10 * 60e3;
const KEY = crypto.randomBytes(32).toString("hex");
const used = new Map<string, number>();

const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const sign = (s: string) => crypto.createHmac("sha256", KEY).update(s).digest("hex");

export const domainOf = (email: string) => String(email || "").trim().toLowerCase().split("@")[1] || "";

export function isDisposable(email: string) {
    const parts = domainOf(email).split(".");
    for (let i = 0; i < parts.length - 1; i++) if (DISPOSABLE.has(parts.slice(i).join("."))) return true;
    return false;
}

export function newChallenge() {
    const salt = `${Date.now() + POW_TTL}.${crypto.randomBytes(8).toString("hex")}`;
    const challenge = sha(salt + crypto.randomInt(POW_MAX));
    return { algorithm: "SHA-256", challenge, salt, maxnumber: POW_MAX, signature: sign(challenge) };
}

export function powOk(p: { challenge?: unknown; salt?: unknown; number?: unknown; signature?: unknown } | null | undefined) {
    if (!p) return false;
    const { challenge, salt, number, signature } = p;
    if (typeof challenge !== "string" || typeof salt !== "string" || typeof signature !== "string") return false;
    const now = Date.now();
    const exp = Number(salt.split(".")[0]);
    if (!(exp > now) || exp > now + POW_TTL + 60e3) return false;
    const want = sign(challenge);
    if (want.length !== signature.length || !crypto.timingSafeEqual(new Uint8Array(Buffer.from(want)), new Uint8Array(Buffer.from(signature)))) return false;
    if (sha(salt + Number(number)) !== challenge) return false;
    used.forEach((e, c) => {
        if (e < now) used.delete(c);
    });
    if (used.has(challenge)) return false;
    used.set(challenge, exp);
    return true;
}

/** The block that stops this sender, if any (and counts it). */
export async function blocked(domainId: mongoose.Types.ObjectId, email: string, ip: string) {
    const e = String(email || "").trim().toLowerCase();
    const d = domainOf(e);
    const ors: any[] = [];
    if (e) ors.push({ kind: "email", value: e });
    if (d) {
        const parts = d.split(".");
        ors.push({ kind: "domain", value: { $in: parts.map((_, i) => parts.slice(i).join(".")).slice(0, -1) } });
    }
    if (ip) ors.push({ kind: "ip", value: ip });
    if (!ors.length) return null;
    return SpamBlockModel.findOneAndUpdate({ domain: domainId, $or: ors }, { $inc: { hits: 1 }, $set: { last: new Date() } });
}

export type Screen = { verdict: "block" | "hold" | "ok"; reasons: string[] };

export async function screen(opts: {
    domainId: mongoose.Types.ObjectId;
    email: string;
    ip: string;
    text: string;
    pow: any;
}): Promise<Screen> {
    if (await blocked(opts.domainId, opts.email, opts.ip)) return { verdict: "block", reasons: [] };
    const reasons: string[] = [];
    if (opts.email && isDisposable(opts.email)) reasons.push("a throwaway email address");
    if (!powOk(opts.pow)) reasons.push("no proof of work (sent by a program, or a browser without scripts)");
    if ((opts.text.match(/https?:\/\/|www\./gi) || []).length > 3) reasons.push("many links");
    return { verdict: reasons.length ? "hold" : "ok", reasons };
}

export async function hold(domainId: mongoose.Types.ObjectId, form: string, email: string, ip: string, reasons: string[], data: Record<string, string>) {
    await HeldFormModel.create({ domain: domainId, form, email: String(email || "").toLowerCase(), ip, reasons, data });
}
