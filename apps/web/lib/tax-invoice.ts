import type { HydratedDocument } from "mongoose";
import type { InternalUser } from "@courselit/orm-models";
import type { InternalInvoice } from "@models/Invoice";
import mongoose from "mongoose";
import DomainModel from "@models/Domain";
import InvoiceModel from "@models/Invoice";
import MembershipModel from "@models/Membership";
import UserModel from "@models/User";
import CourseModel from "@models/Course";
import CommunityModel from "@models/Community";
import PaymentPlanModel from "@models/PaymentPlan";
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

/** Formats an Australian business number as 51 824 753 556 (anything else is shown as typed). */
export const formatAbn = (abn: string) => {
    const digits = String(abn || "").replace(/\s+/g, "");
    return /^\d{11}$/.test(digits)
        ? `${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`
        : String(abn || "");
};

/**
 * Sends the buyer a tax invoice (when the business is registered for GST or its country's equivalent; a receipt otherwise) the first time a payment
 * is recorded, and records the number and tax on its invoice, or on each of them when several things were paid for at
 * once (one number, one email). Safe to call again (a retried webhook): it does nothing the second time. A failure here
 * is logged and never stops the payment from being recorded. Prices include the tax.
 */
export async function issueTaxInvoice(
    domainId: mongoose.Types.ObjectId,
    invoiceIds: string | string[],
) {
    try {
        const wanted = ([] as string[]).concat(invoiceIds);
        const found: HydratedDocument<InternalInvoice>[] = [];
        for (const invoiceId of wanted) {
            const invoice = await InvoiceModel.findOne({
                domain: domainId,
                invoiceId,
            });
            if (!invoice || invoice.status !== "paid" || !(invoice.amount > 0)) {
                continue;
            }
            // Claim it so two deliveries of the same webhook cannot both issue one.
            const claimed = await InvoiceModel.updateOne(
                { _id: invoice._id, number: { $exists: false } },
                { $set: { number: "issuing" } },
            );
            if (claimed.modifiedCount) found.push(invoice);
        }
        if (!found.length) {
            return;
        }

        const domain = await DomainModel.findOneAndUpdate(
            { _id: domainId },
            { $inc: { invoiceCounter: 1 } },
            { returnDocument: "after" },
        );
        if (!domain) throw new Error("The site was not found");
        const number = String(domain.invoiceCounter).padStart(6, "0");
        const settings = domain.settings || {};
        const tax = taxOf(settings);
        let gst = 0;
        for (const invoice of found) {
            const share = taxIncluded(invoice.amount, tax);
            gst = roundMoney(gst + share);
            await InvoiceModel.updateOne(
                { _id: invoice._id },
                { $set: { number, gstAmount: share } },
            );
        }

        const cur = found[0].currencyISOCode || settings.currencyISOCode || "aud";
        const row = (label: string, value: string, bold = false) =>
            `<tr><td style="padding:6px 0;${bold ? "font-weight:bold;" : ""}">${label}</td><td style="padding:6px 0;text-align:right;${bold ? "font-weight:bold;" : ""}">${value}</td></tr>`;
        let user: InternalUser | null = null;
        let itemRows = "";
        let postage = 0;
        let total = 0;
        const names: string[] = [];
        for (const invoice of found) {
            const membership = await MembershipModel.findOne({
                domain: domainId,
                membershipId: invoice.membershipId,
            });
            if (!membership) continue;
            user =
                user ??
                (await UserModel.findOne({
                    domain: domainId,
                    userId: membership.userId,
                }));
            let item = "Purchase";
            if (membership.entityType === "course") {
                const course = await CourseModel.findOne({
                    domain: domainId,
                    courseId: membership.entityId,
                });
                item = course?.title || item;
            } else if (membership.entityType === "community") {
                const community = await CommunityModel.findOne({
                    domain: domainId,
                    communityId: membership.entityId,
                });
                item = community?.name || item;
            }
            const plan = membership.paymentPlanId
                ? await PaymentPlanModel.findOne({
                      domain: domainId,
                      planId: membership.paymentPlanId,
                  })
                : null;
            // Extra postage paid later for a parcel: only a postage line.
            if (invoice.postageOnly) {
                names.push(`Extra postage, ${item}`);
                postage = roundMoney(postage + invoice.amount);
                total = roundMoney(total + invoice.amount);
                continue;
            }
            names.push(item);
            // A line for each size or colour bought, when they add up to what was charged (a discount code makes them differ).
            const goods = roundMoney(invoice.amount - (invoice.shippingAmount || 0));
            const lines = invoice.items ?? [];
            const listed = lines.length > 0 && Math.abs(lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0) - goods) < 0.005;
            itemRows += listed
                ? lines
                      .map((l) => row(`${escapeHtml(item)}${l.chosen?.length ? ` <span style="color:#6c645a">(${escapeHtml(l.chosen.map((c) => c.value).join(", "))})</span>` : ""}${l.quantity > 1 ? ` &times; ${l.quantity}` : ""}`, formatMoney(l.unitPrice * l.quantity, cur)))
                      .join("")
                : row(`${escapeHtml(item)}${plan?.name ? ` <span style="color:#6c645a">(${escapeHtml(plan.name)})</span>` : ""}`, formatMoney(goods, cur));
            postage = roundMoney(postage + (invoice.shippingAmount || 0));
            total = roundMoney(total + invoice.amount);
        }
        if (!user?.email) return;
        const subject = names.length > 1 ? `${names[0]} and ${names.length - 1} more` : names[0];

        const seller = settings.businessName || settings.title || "";
        const date = new Date(found[0].updatedAt || Date.now()).toLocaleDateString(
            DATE_LOCALE,
            {
                day: "numeric",
                month: "long",
                year: "numeric",
                timeZone: businessTimeZone(),
            },
        );
        const title = tax?.invoice ?? "Receipt";
        const bodyHtml = `<h2 style="margin:0 0 4px">${title} ${number}</h2>
<p style="margin:0 0 14px;color:#6c645a">${escapeHtml(date)}</p>
<p style="margin:0 0 14px"><strong>${escapeHtml(seller)}</strong>${settings.businessAbn ? `<br>${countryOf(settings).businessNumber} ${escapeHtml(formatAbn(settings.businessAbn))}` : ""}${settings.businessAddress ? `<br>${escapeHtml(settings.businessAddress)}` : ""}${settings.businessEmail ? `<br>${escapeHtml(settings.businessEmail)}` : ""}</p>
<p style="margin:0 0 14px">Billed to: ${escapeHtml(user.name || user.email)}${user.name ? ` (${escapeHtml(user.email)})` : ""}</p>
<table style="width:100%;border-collapse:collapse;border-top:1px solid #ddd;border-bottom:1px solid #ddd">
${itemRows}
${postage ? row("Postage", formatMoney(postage, cur)) : ""}
${tax ? row(`Total price includes ${tax.name} of`, formatMoney(gst, cur)) : ""}
${row("Total paid", formatMoney(total, cur), true)}
</table>
<p style="margin:14px 0 0;font-size:13px;color:#6c645a">Paid by card. ${tax ? `Keep this email as your ${tax.invoice.replace(/^Tax/, "tax")}.` : "Keep this email as your receipt."} If something is not as described or does not work, reply to this email and we will put it right.</p>`;

        await addMailJob({
            to: [user.email],
            subject: `${title} ${number}: ${subject}`,
            body: brandedEmail({
                siteTitle: settings.title || seller,
                bodyHtml,
            }),
            from: getEmailFrom({
                name: settings.title || domain.name,
                email: process.env.EMAIL_FROM || "",
            }),
        });
    } catch (e: any) {
        error(`Could not issue a tax invoice: ${e.message}`, { invoiceIds });
    }
}
