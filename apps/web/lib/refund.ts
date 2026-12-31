import type { HydratedDocument } from "mongoose";
import type { InternalMembership } from "@courselit/orm-models";
import type { Domain } from "@models/Domain";
import type { InternalInvoice } from "@models/Invoice";
import type { InternalOrder } from "@models/Order";
import mongoose from "mongoose";
import DomainModel from "@models/Domain";
import InvoiceModel from "@models/Invoice";
import MembershipModel from "@models/Membership";
import UserModel from "@models/User";
import CourseModel from "@models/Course";
import CommunityModel from "@models/Community";
import { addMailJob } from "@/services/queue";
import {
    DATE_LOCALE,
    brandedEmail,
    countryOf,
    escapeHtml,
    formatMoney,
    getEmailFrom,
    roundMoney,
    taxIncluded,
    taxOf,
} from "@courselit/utils";
import { businessTimeZone } from "@courselit/common-logic";
import { error } from "@/services/logger";
import OrderModel from "@models/Order";
import { endIncludedAccess } from "@/lib/tier-access";
import { formatAbn } from "@/lib/tax-invoice";

/**
 * True when refunding this payment should not end the person's access: it was the extra charge for moving between plans, or
 * they bought the same physical item more than once and another purchase is still paid for.
 */
async function keepsAccess(domainId: mongoose.Types.ObjectId, invoice: HydratedDocument<InternalInvoice>) {
    if (invoice.planChange || invoice.postageOnly) return true;
    if (!invoice.items?.length) return false;
    return !!(await InvoiceModel.exists({ domain: domainId, membershipId: invoice.membershipId, status: "paid", refundedAt: { $exists: false }, _id: { $ne: invoice._id } }));
}

/**
 * Tells the owner a refund has been recorded (made here or in Stripe's dashboard): what, to whom, the credit note, and what
 * happened to access and to a physical order. Never stops the refund or the buyer's credit note.
 */
async function tellOwner(
    domain: Domain,
    membership: InternalMembership | null,
    r: { number: string; amount: number; whole: boolean; currency: string; reason?: string; order: Pick<InternalOrder, "status"> | null; keeps?: boolean },
) {
    try {
        const to = domain.settings?.businessEmail || domain.email;
        if (!to) return;
        const user = membership ? await UserModel.findOne({ domain: domain._id, userId: membership.userId }) : null;
        let item = "a purchase";
        if (membership?.entityType === "course") {
            const c = await CourseModel.findOne({ domain: domain._id, courseId: membership.entityId });
            item = c?.title || item;
        } else if (membership?.entityType === "community") {
            const c = await CommunityModel.findOne({ domain: domain._id, communityId: membership.entityId });
            item = c?.name || item;
        }
        const lines = [
            `${formatMoney(r.amount, r.currency)} was refunded to ${user?.email || "a buyer"} for ${item}. Credit note ${r.number}.`,
            r.reason ? `Reason: ${r.reason}` : "",
            r.whole ? (r.keeps ? "The whole payment is now refunded. They keep access (it was not their only payment)." : "The whole payment is now refunded, so their access has ended.") : "This was a part refund: they keep access.",
            r.whole && r.order
                ? r.order.status === "sent"
                    ? "Their order had already been sent."
                    : "Their unsent order is cancelled. Stock is not put back by itself: change it on the product if you want it back."
                : "",
        ].filter(Boolean);
        await addMailJob({
            to: [to],
            subject: `Refund made: ${formatMoney(r.amount, r.currency)}, ${item} (${r.number})`,
            body: brandedEmail({
                siteTitle: domain.settings?.title || "",
                bodyHtml: lines.map((l) => `<p style="margin:0 0 10px">${escapeHtml(l)}</p>`).join(""),
            }),
            from: getEmailFrom({ name: domain.settings?.title || domain.name, email: process.env.EMAIL_FROM || "" }),
        });
    } catch (e: any) {
        error(`Could not tell the owner about a refund: ${e.message}`, { number: r.number });
    }
}

/**
 * Records a full refund of a paid invoice (what is left after any part refunds): marks it refunded (once only), takes the buyer's access away, and emails
 * a credit note (CN-000001…) that reverses the tax invoice, tax included. Called both when the owner refunds from the
 * Payments page and when Stripe reports a refund made in its own dashboard, so a repeat is harmless.
 * Returns true if this call recorded it.
 */
export async function processRefund(
    domainId: mongoose.Types.ObjectId,
    invoiceId: string,
): Promise<boolean> {
    try {
        const invoice = await InvoiceModel.findOne({ domain: domainId, invoiceId });
        if (!invoice || invoice.status !== "paid") return false;
        const claimed = await InvoiceModel.updateOne(
            { _id: invoice._id, refundedAt: { $exists: false } },
            { $set: { refundedAt: new Date() } },
        );
        if (!claimed.modifiedCount) return false;

        const domain = await DomainModel.findOneAndUpdate(
            { _id: domainId },
            { $inc: { creditNoteCounter: 1 } },
            { returnDocument: "after" },
        );
        if (!domain) throw new Error("The site was not found");
        const number = `CN-${String(domain.creditNoteCounter).padStart(6, "0")}`;
        const settings = domain.settings || {};
        const tax = taxOf(settings);
        const money = (n: number) => formatMoney(n, invoice.currencyISOCode);
        // After part refunds only the rest is refunded now (and its share of the tax).
        const remaining = roundMoney(invoice.amount - (invoice.refundedTotal || 0));
        const gst = tax && invoice.gstAmount ? roundMoney(invoice.gstAmount * (remaining / invoice.amount)) : 0;
        await InvoiceModel.updateOne(
            { _id: invoice._id },
            {
                $set: { refundNumber: number, refundAmount: invoice.amount, refundedTotal: invoice.amount },
                // After part refunds, the credit note for the rest joins them, so the list adds up to the payment.
                ...((invoice.refundedTotal || 0) > 0
                    ? { $push: { partRefunds: { refundId: "rest", amount: remaining, number, reason: "", at: new Date() } } }
                    : {}),
            },
        );

        // A physical order that has not gone out is cancelled (the owner puts the stock back if wanted).
        const order = await OrderModel.findOne({ domain: domainId, invoiceId });
        const orderBefore = order ? { status: order.status } : null;
        await OrderModel.updateOne({ domain: domainId, invoiceId, status: { $ne: "sent" } }, { $set: { status: "cancelled" } });
        const membership = await MembershipModel.findOne({ domain: domainId, membershipId: invoice.membershipId });
        const keeps = await keepsAccess(domainId, invoice);
        if (membership && !keeps) {
            // The purchase is undone: access ends (the record is kept).
            membership.status = "expired";
            await membership.save();
            await endIncludedAccess(domainId, membership);
        }
        await tellOwner(domain, membership, { currency: invoice.currencyISOCode, number, amount: remaining, whole: true, order: orderBefore, keeps });
        const user = membership
            ? await UserModel.findOne({ domain: domainId, userId: membership.userId })
            : null;
        if (!membership || !user?.email) return true;

        let item = "Purchase";
        if (membership.entityType === "course") {
            const c = await CourseModel.findOne({ domain: domainId, courseId: membership.entityId });
            item = c?.title || item;
        } else if (membership.entityType === "community") {
            const c = await CommunityModel.findOne({ domain: domainId, communityId: membership.entityId });
            item = c?.name || item;
        }
        const seller = settings.businessName || settings.title || "";
        const date = new Date().toLocaleDateString(DATE_LOCALE, { day: "numeric", month: "long", year: "numeric", timeZone: businessTimeZone() });
        const row = (l: string, v: string, bold = false) =>
            `<tr><td style="padding:6px 0;${bold ? "font-weight:bold;" : ""}">${l}</td><td style="padding:6px 0;text-align:right;${bold ? "font-weight:bold;" : ""}">${v}</td></tr>`;
        const bodyHtml = `<h2 style="margin:0 0 4px">${tax ? tax.creditNote : "Refund"} ${number}</h2>
<p style="margin:0 0 14px;color:#6c645a">${escapeHtml(date)}${invoice.number && invoice.number !== "issuing" ? `. Refund of ${tax ? tax.invoice.replace(/^Tax/, "tax") : "receipt"} ${escapeHtml(invoice.number)}` : ""}</p>
<p style="margin:0 0 14px"><strong>${escapeHtml(seller)}</strong>${settings.businessAbn ? `<br>${countryOf(settings).businessNumber} ${escapeHtml(formatAbn(settings.businessAbn))}` : ""}</p>
<p style="margin:0 0 14px">Refunded to: ${escapeHtml(user.name || user.email)}</p>
<table style="width:100%;border-collapse:collapse;border-top:1px solid #ddd;border-bottom:1px solid #ddd">
${row(escapeHtml(item), "-" + money(remaining))}
${gst ? row(`${tax?.name} included in the refund`, "-" + money(gst)) : ""}
${row("Total refunded", money(remaining), true)}
</table>
<p style="margin:14px 0 0;font-size:13px;color:#6c645a">The refund goes back to the card you paid with. Your bank can take a few days to show it.${keeps ? "" : " Access to this product has ended."}</p>`;
        await addMailJob({
            to: [user.email],
            subject: `${tax ? "Credit note" : "Refund"} ${number}: ${item}`,
            body: brandedEmail({ siteTitle: settings.title || seller, bodyHtml }),
            from: getEmailFrom({ name: settings.title || domain.name, email: process.env.EMAIL_FROM || "" }),
        });
        return true;
    } catch (e: any) {
        error(`Could not record a refund: ${e.message}`, { invoiceId });
        return false;
    }
}

/**
 * Records a PART refund of a paid invoice (once per Stripe refund id): adds it to the invoice's part refunds, emails a credit note
 * (CN-000001…) for just that amount with its share of the tax, and keeps the buyer's access. If the part refunds add up to the whole
 * payment, the purchase is undone like a full refund (access ends, an unsent order is cancelled), without a second credit note.
 * Called when the owner refunds part from the Payments page and when Stripe reports a part refund made in its own dashboard.
 * Returns true if this call recorded it.
 */
export async function processPartRefund(
    domainId: mongoose.Types.ObjectId,
    invoiceId: string,
    amountIn: number,
    refundId: string,
    reason?: string,
): Promise<boolean> {
    try {
        const amount = roundMoney(Number(amountIn));
        const invoice = await InvoiceModel.findOne({ domain: domainId, invoiceId });
        if (!invoice || invoice.status !== "paid" || invoice.refundedAt || !(amount > 0)) return false;
        const domain = await DomainModel.findOneAndUpdate({ _id: domainId }, { $inc: { creditNoteCounter: 1 } }, { returnDocument: "after" });
        if (!domain) throw new Error("The site was not found");
        const number = `CN-${String(domain.creditNoteCounter).padStart(6, "0")}`;
        const entry = { refundId, amount, number, reason: (reason || "").slice(0, 200), at: new Date() };
        // Once per refund id, and never more than was paid.
        const claimed = await InvoiceModel.updateOne(
            {
                _id: invoice._id,
                refundedAt: { $exists: false },
                "partRefunds.refundId": { $ne: refundId },
                $expr: { $lte: [{ $add: [{ $ifNull: ["$refundedTotal", 0] }, amount] }, invoice.amount + 0.005] },
            },
            { $push: { partRefunds: entry }, $inc: { refundedTotal: amount } },
        );
        if (!claimed.modifiedCount) {
            // the number was taken for nothing: give it back so credit notes have no gaps
            await DomainModel.updateOne({ _id: domainId, creditNoteCounter: domain.creditNoteCounter }, { $inc: { creditNoteCounter: -1 } });
            return false;
        }
        const fresh = await InvoiceModel.findOne({ _id: invoice._id });
        const refunded = fresh?.refundedTotal ?? amount;
        const settings = domain.settings || {};
        const tax = taxOf(settings);
        const money = (n: number) => formatMoney(n, invoice.currencyISOCode);
        const gst = invoice.gstAmount ? taxIncluded(amount, tax) : 0;
        const whole = refunded >= invoice.amount - 0.005;
        const membership = await MembershipModel.findOne({ domain: domainId, membershipId: invoice.membershipId });
        const order = whole ? await OrderModel.findOne({ domain: domainId, invoiceId }) : null;
        const orderBefore = order ? { status: order.status } : null;
        if (whole) {
            await InvoiceModel.updateOne({ _id: invoice._id }, { $set: { refundedAt: new Date(), refundNumber: number, refundAmount: invoice.amount } });
            await OrderModel.updateOne({ domain: domainId, invoiceId, status: { $ne: "sent" } }, { $set: { status: "cancelled" } });
            if (membership && !(await keepsAccess(domainId, invoice))) {
                membership.status = "expired";
                await membership.save();
                await endIncludedAccess(domainId, membership);
            }
        }
        const keeps = whole ? await keepsAccess(domainId, invoice) : false;
        await tellOwner(domain, membership, { currency: invoice.currencyISOCode, number, amount, whole, reason: entry.reason, order: orderBefore, keeps });
        const user = membership ? await UserModel.findOne({ domain: domainId, userId: membership.userId }) : null;
        if (!membership || !user?.email) return true;
        let item = "Purchase";
        if (membership?.entityType === "course") {
            const c = await CourseModel.findOne({ domain: domainId, courseId: membership.entityId });
            item = c?.title || item;
        } else if (membership?.entityType === "community") {
            const c = await CommunityModel.findOne({ domain: domainId, communityId: membership.entityId });
            item = c?.name || item;
        }
        const seller = settings.businessName || settings.title || "";
        const date = new Date().toLocaleDateString(DATE_LOCALE, { day: "numeric", month: "long", year: "numeric", timeZone: businessTimeZone() });
        const row = (l: string, v: string, bold = false) =>
            `<tr><td style="padding:6px 0;${bold ? "font-weight:bold;" : ""}">${l}</td><td style="padding:6px 0;text-align:right;${bold ? "font-weight:bold;" : ""}">${v}</td></tr>`;
        const left = roundMoney(invoice.amount - refunded);
        const bodyHtml = `<h2 style="margin:0 0 4px">${tax ? tax.creditNote : "Part refund"} ${number}</h2>
<p style="margin:0 0 14px;color:#6c645a">${escapeHtml(date)}${invoice.number && invoice.number !== "issuing" ? `. Part refund of ${tax ? tax.invoice.replace(/^Tax/, "tax") : "receipt"} ${escapeHtml(invoice.number)}` : ""}</p>
<p style="margin:0 0 14px"><strong>${escapeHtml(seller)}</strong>${settings.businessAbn ? `<br>${countryOf(settings).businessNumber} ${escapeHtml(formatAbn(settings.businessAbn))}` : ""}</p>
<p style="margin:0 0 14px">Refunded to: ${escapeHtml(user.name || user.email)}</p>
${entry.reason ? `<p style="margin:0 0 14px">Reason: ${escapeHtml(entry.reason)}</p>` : ""}
<table style="width:100%;border-collapse:collapse;border-top:1px solid #ddd;border-bottom:1px solid #ddd">
${row(escapeHtml(item) + " (part refund)", "-" + money(amount))}
${gst ? row(`${tax?.name} included in this refund`, "-" + money(gst)) : ""}
${row("Total refunded now", money(amount), true)}
</table>
<p style="margin:14px 0 0;font-size:13px;color:#6c645a">The refund goes back to the card you paid with. Your bank can take a few days to show it. ${whole ? (keeps ? "" : "Access to this product has ended.") : `You keep access. The original payment was ${money(invoice.amount)}; ${money(left)} of it has not been refunded.`}</p>`;
        await addMailJob({
            to: [user.email],
            subject: `${tax ? "Credit note" : "Part refund"} ${number}: ${item}`,
            body: brandedEmail({ siteTitle: settings.title || seller, bodyHtml }),
            from: getEmailFrom({ name: settings.title || domain.name, email: process.env.EMAIL_FROM || "" }),
        });
        return true;
    } catch (e: any) {
        error(`Could not record a part refund: ${e.message}`, { invoiceId });
        return false;
    }
}
