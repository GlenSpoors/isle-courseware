import mongoose from "mongoose";
import { getEmailFrom } from "@courselit/utils";
import { businessTimeZone } from "@courselit/common-logic";
import { addMailJob } from "./handler";
import { brandedEmail, emailButton } from "./email-brand";
import { getSiteUrl } from "../utils/get-site-url";
import { captureError, getDomainId } from "../observability/posthog";

/**
 * Two reminders for the owner of physical products, checked every few hours (PRINTING_NOTICES_EVERY_MS, default 6 hours):
 *  - Supplies at or under their reorder level: one email listing the newly low ones (flagged `lowNotified` until restocked).
 *  - Proofs a year old: a live, proof-tracked product whose proof was approved over a year ago gets one email asking for a re-proof
 *    (noted on the product as `proof.reproofNotifiedFor`, so each approval is reminded once).
 * Works on the raw collections so it does not depend on this app's partial copies of the models.
 */
const EVERY_MS = Number(process.env.PRINTING_NOTICES_EVERY_MS) || 6 * 60 * 60 * 1000;
const YEAR_DAYS = 365;

const escapeHtml = (value: string) =>
    String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

/** yyyy-mm-dd of `now` minus a number of days (the proof dates are in the business's own time zone; a day either way does not matter here). */
export function dateDaysAgo(now: Date, days: number): string {
    return new Date(now.getTime() - days * 24 * 3600 * 1000).toLocaleDateString("en-CA", { timeZone: businessTimeZone() });
}

export async function sendPrintingNotices(now: Date = new Date()) {
    const db = mongoose.connection.db;
    if (!db) return;
    const domains: any[] = await db.collection("domains").find({}).toArray();
    for (const domain of domains) {
        const to = domain.settings?.businessEmail || domain.email;
        if (!to) continue;
        const siteUrl = getSiteUrl(domain as any);
        const siteTitle = domain.settings?.title || domain.name;
        const from = getEmailFrom({ name: siteTitle, email: process.env.EMAIL_FROM || "" });

        // ---- supplies at their reorder level
        const supplies = db.collection("supplies");
        const low: any[] = await supplies
            .find({
                domain: domain._id,
                reorderAt: { $gt: 0 },
                lowNotified: { $ne: true },
                $expr: { $lte: ["$inStock", "$reorderAt"] },
            })
            .toArray();
        if (low.length) {
            // Claim them first, so a restart cannot send the same notice twice.
            await supplies.updateMany({ _id: { $in: low.map((s) => s._id) } }, { $set: { lowNotified: true } });
            const rows = low
                .map((s) => `<li>${escapeHtml(s.name)}: ${s.inStock ?? 0} left${s.unit ? " " + escapeHtml(s.unit) : ""} (reorder level ${s.reorderAt})${s.supplier ? `. Reorder from: ${escapeHtml(s.supplier)}` : ""}</li>`)
                .join("");
            await addMailJob({
                to: [to],
                subject: `Time to reorder: ${low.map((s) => s.name).join(", ").slice(0, 80)}`,
                body: brandedEmail({
                    siteTitle,
                    siteUrl,
                    bodyHtml: `<p style="margin:0 0 10px">These supplies have fallen to their reorder level:</p><ul style="margin:0 0 14px;padding-left:18px">${rows}</ul>${emailButton(`${siteUrl}/dashboard/printing`, "Open Printing")}`,
                }),
                from,
                domainId: getDomainId(domain._id),
            });
        }
        // Restocked: the next time it falls to its level, tell the owner again.
        await supplies.updateMany(
            { domain: domain._id, lowNotified: true, $expr: { $gt: ["$inStock", "$reorderAt"] } },
            { $unset: { lowNotified: "" } },
        );

        // ---- proofs a year old
        const cutoff = dateDaysAgo(now, YEAR_DAYS);
        const old: any[] = await db
            .collection("courses")
            .find({
                domain: domain._id,
                "details.physical.proof.tracked": true,
                "details.physical.proof.status": "live",
                "details.physical.proof.approvedAt": { $lte: cutoff },
            })
            .toArray();
        const due = old.filter((c) => c.details.physical.proof.reproofNotifiedFor !== c.details.physical.proof.approvedAt);
        if (due.length) {
            for (const c of due) {
                await db.collection("courses").updateOne(
                    { _id: c._id },
                    { $set: { "details.physical.proof.reproofNotifiedFor": c.details.physical.proof.approvedAt } },
                );
            }
            const rows = due
                .map((c) => `<li><a href="${siteUrl}/dashboard/product/${encodeURIComponent(c.courseId)}/manage">${escapeHtml(c.title)}</a> (proof approved ${escapeHtml(c.details.physical.proof.approvedAt)})</li>`)
                .join("");
            await addMailJob({
                to: [to],
                subject: `Time for a new proof: ${due.map((c) => c.title).join(", ").slice(0, 80)}`,
                body: brandedEmail({
                    siteTitle,
                    siteUrl,
                    bodyHtml: `<p style="margin:0 0 10px">These items were last proofed over a year ago. Printers change papers, machines and prices, so order a new proof to your own address and check it again:</p><ul style="margin:0 0 14px;padding-left:18px">${rows}</ul><p style="margin:0;color:#6c645a;font-size:13px">On the product's Manage page set it back to <em>Proof ordered</em> when you order the proof (it stops being sold until you approve it and put it on sale again), or leave it on sale and approve a fresh proof when it arrives.</p>`,
                }),
                from,
                domainId: getDomainId(domain._id),
            });
        }
    }
}

export async function processPrintingNotices() {
    // eslint-disable-next-line no-constant-condition
    while (true) {
        try {
            await sendPrintingNotices();
        } catch (err: any) {
            captureError({
                error: err,
                source: "processPrintingNotices.loop",
                domainId: getDomainId(),
            });
        }
        await new Promise((resolve) => setTimeout(resolve, EVERY_MS));
    }
}
