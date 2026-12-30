import { NextRequest } from "next/server";
import DomainModel from "@models/Domain";
import { escapeHtml } from "@/lib/email-brand";
import { error } from "@/services/logger";
import { sendContactMail } from "@/lib/contact-mail";
import { hold, screen } from "@/lib/spam-guard";

/**
 * Receives the contact form on the public website (a plain form post from a static page; no sign-in) and emails it to the
 * business address, with Reply-To set to the sender. Spam defences: a hidden field people never see, size limits, a few
 * messages an hour from one address, and the spam guard (lib/spam-guard.ts): blocked senders are dropped quietly; a
 * throwaway address, no proof of work (the page's script solves it) or many links is held for the owner
 * (Dashboard → Held and blocked), and only then stored.
 */
const HOUR = 3600e3;
const hits = new Map<string, number[]>();
function limited(key: string, max: number) {
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((t) => now - t < HOUR);
    if (hits.size > 5000) hits.clear();
    if (recent.length >= max) {
        hits.set(key, recent);
        return true;
    }
    hits.set(key, [...recent, now]);
    return false;
}

const oneLine = (value: unknown, max: number) => String(value ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);

/** A small page in answer, with the way back to where the form was. */
function answer(status: number, title: string, text: string, back: string) {
    const link = back ? `<p><a href="${escapeHtml(back)}">Back to the website</a></p>` : `<p><a href="javascript:history.back()">Go back</a></p>`;
    return new Response(
        `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title><style>body{font:17px/1.6 system-ui,sans-serif;margin:0;background:#f6f4ef;color:#1f1f1f}main{max-width:34em;margin:12vh auto;padding:0 20px}a{color:#1e5d58}</style></head><body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(text)}</p>${link}</main></body></html>`,
        { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } },
    );
}

export async function POST(req: NextRequest) {
    const referer = req.headers.get("referer") || "";
    const back = /^https?:\/\/[^\s"'<>]+$/.test(referer) ? referer.slice(0, 500) : "";
    try {
        if (Number(req.headers.get("content-length") || 0) > 20000) return answer(413, "Too long", "Please send a shorter message.", back);
        const form = await req.formData().catch(() => null);
        if (!form) return answer(400, "Not sent", "The form could not be read.", back);
        // The hidden field: filled in only by programs.
        if (String(form.get("website") ?? "")) return answer(200, "Sent", "Thank you. Your message is on its way.", back);
        const name = oneLine(form.get("name"), 100);
        const email = oneLine(form.get("email"), 200);
        const message = String(form.get("message") ?? "").replace(/\r\n?/g, "\n").trim().slice(0, 5000);
        if (!name || !/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/.test(email) || message.length < 3) {
            return answer(400, "Not sent", "A name, a working email address and a message are needed.", back);
        }
        const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
        if (limited("ip:" + ip, 5) || limited("all", 200)) return answer(429, "Not sent", "There have been a lot of messages just now. Please try again later.", back);

        const domain: any = await (DomainModel as any).findOne({ name: req.headers.get("domain") });
        if (!domain?.settings?.businessEmail && !domain?.email) return answer(503, "Not sent", "Messages cannot be received at the moment.", back);
        const page = oneLine(form.get("page"), 200);
        const pow = {
            challenge: form.get("pow_challenge"),
            salt: form.get("pow_salt"),
            number: form.get("pow_number"),
            signature: form.get("pow_signature"),
        };
        const verdict = await screen({ domainId: domain._id, email, ip, text: message, pow });
        if (verdict.verdict === "block") return answer(200, "Sent", "Thank you. Your message is on its way.", back);
        if (verdict.verdict === "hold") {
            await hold(domain._id, "contact", email, ip, verdict.reasons, { name, email, message, page });
            return answer(200, "Thank you", "Your message is waiting for a quick check by a person, because it looked a little like spam. Once it is through it goes on as usual.", back);
        }
        await sendContactMail(domain, { name, email, message, page });
        return answer(200, "Sent", "Thank you. Your message is on its way.", back);
    } catch (e: any) {
        error(`Could not send a contact message: ${e.message}`, {});
        return answer(500, "Not sent", "Something went wrong. Please try again, or send an email instead.", back);
    }
}
