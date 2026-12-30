import mongoose from "mongoose";
import DomainModel from "@models/Domain";
import InvoiceModel from "@models/Invoice";
import MembershipModel from "@models/Membership";
import UserModel from "@models/User";
import CourseModel from "@models/Course";
import CommunityModel from "@models/Community";
import PaymentPlanModel from "@models/PaymentPlan";
import { addMailJob } from "@/services/queue";
import { brandedEmail, escapeHtml } from "@/lib/email-brand";
import { getEmailFrom } from "@courselit/utils";
import { businessTimeZone } from "@courselit/common-logic";
import { error } from "@/services/logger";

const money = (amount: number, currency: string) =>
    `${currency.toUpperCase() === "AUD" ? "A$" : ""}${amount.toFixed(2)}${currency.toUpperCase() === "AUD" ? "" : ` ${currency.toUpperCase()}`}`;

/** GST included in a GST-inclusive price: one eleventh, to the cent. */
export const gstIncluded = (amount: number) =>
    Math.round((amount / 11) * 100) / 100;

/** Formats an ABN as 51 824 753 556 (anything else is shown as typed). */
export const formatAbn = (abn: string) => {
    const digits = String(abn || "").replace(/\s+/g, "");
    return /^\d{11}$/.test(digits)
        ? `${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`
        : String(abn || "");
};

/**
 * Sends the buyer a tax invoice (when the business is registered for GST; a receipt otherwise) the first time a payment
 * is recorded, and records the number and GST on its invoice, or on each of them when several things were paid for at
 * once (one number, one email). Safe to call again (a retried webhook): it does nothing the second time. A failure here
 * is logged and never stops the payment from being recorded. Prices are GST-inclusive, so the GST is one eleventh.
 */
export async function issueTaxInvoice(
    domainId: mongoose.Types.ObjectId,
    invoiceIds: string | string[],
) {
    try {
        const wanted = ([] as string[]).concat(invoiceIds);
        const found: any[] = [];
        for (const invoiceId of wanted) {
            const invoice: any = await (InvoiceModel as any).findOne({
                domain: domainId,
                invoiceId,
            });
            if (!invoice || invoice.status !== "paid" || !(invoice.amount > 0)) {
                continue;
            }
            // Claim it so two deliveries of the same webhook cannot both issue one.
            const claimed = await (InvoiceModel as any).updateOne(
                { _id: invoice._id, number: { $exists: false } },
                { $set: { number: "issuing" } },
            );
            if (claimed.modifiedCount) found.push(invoice);
        }
        if (!found.length) {
            return;
        }

        const domain: any = await (DomainModel as any).findOneAndUpdate(
            { _id: domainId },
            { $inc: { invoiceCounter: 1 } },
            { returnDocument: "after" },
        );
        const number = String(domain.invoiceCounter).padStart(6, "0");
        const settings = domain.settings || {};
        const gstRegistered = !!settings.businessGst;
        let gst = 0;
        for (const invoice of found) {
            const share = gstRegistered ? gstIncluded(invoice.amount) : 0;
            gst = Math.round((gst + share) * 100) / 100;
            await (InvoiceModel as any).updateOne(
                { _id: invoice._id },
                { $set: { number, gstAmount: share } },
            );
        }

        const cur = found[0].currencyISOCode || "aud";
        const row = (label: string, value: string, bold = false) =>
            `<tr><td style="padding:6px 0;${bold ? "font-weight:bold;" : ""}">${label}</td><td style="padding:6px 0;text-align:right;${bold ? "font-weight:bold;" : ""}">${value}</td></tr>`;
        let user: any = null;
        let itemRows = "";
        let postage = 0;
        let total = 0;
        const names: string[] = [];
        for (const invoice of found) {
            const membership: any = await (MembershipModel as any).findOne({
                domain: domainId,
                membershipId: invoice.membershipId,
            });
            if (!membership) continue;
            user =
                user ??
                (await (UserModel as any).findOne({
                    domain: domainId,
                    userId: membership.userId,
                }));
            let item = "Purchase";
            if (membership.entityType === "course") {
                const course: any = await (CourseModel as any).findOne({
                    domain: domainId,
                    courseId: membership.entityId,
                });
                item = course?.title || item;
            } else if (membership.entityType === "community") {
                const community: any = await (CommunityModel as any).findOne({
                    domain: domainId,
                    communityId: membership.entityId,
                });
                item = community?.name || item;
            }
            const plan: any = membership.paymentPlanId
                ? await (PaymentPlanModel as any).findOne({
                      domain: domainId,
                      planId: membership.paymentPlanId,
                  })
                : null;
            // Extra postage paid later for a parcel: only a postage line.
            if (invoice.postageOnly) {
                names.push(`Extra postage, ${item}`);
                postage = Math.round((postage + invoice.amount) * 100) / 100;
                total = Math.round((total + invoice.amount) * 100) / 100;
                continue;
            }
            names.push(item);
            // A line for each size or colour bought, when they add up to what was charged (a discount code makes them differ).
            const goods = Math.round((invoice.amount - (invoice.shippingAmount || 0)) * 100) / 100;
            const lines: any[] = invoice.items ?? [];
            const listed = lines.length > 0 && Math.abs(lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0) - goods) < 0.005;
            itemRows += listed
                ? lines
                      .map((l) => row(`${escapeHtml(item)}${l.chosen?.length ? ` <span style="color:#6c645a">(${escapeHtml(l.chosen.map((c: any) => c.value).join(", "))})</span>` : ""}${l.quantity > 1 ? ` &times; ${l.quantity}` : ""}`, money(l.unitPrice * l.quantity, cur)))
                      .join("")
                : row(`${escapeHtml(item)}${plan?.name ? ` <span style="color:#6c645a">(${escapeHtml(plan.name)})</span>` : ""}`, money(goods, cur));
            postage = Math.round((postage + (invoice.shippingAmount || 0)) * 100) / 100;
            total = Math.round((total + invoice.amount) * 100) / 100;
        }
        if (!user?.email) return;
        const subject = names.length > 1 ? `${names[0]} and ${names.length - 1} more` : names[0];

        const seller = settings.businessName || settings.title || "";
        const date = new Date(found[0].updatedAt || Date.now()).toLocaleDateString(
            "en-AU",
            {
                day: "numeric",
                month: "long",
                year: "numeric",
                timeZone: businessTimeZone(),
            },
        );
        const title = gstRegistered ? "Tax invoice" : "Receipt";
        const bodyHtml = `<h2 style="margin:0 0 4px">${title} ${number}</h2>
<p style="margin:0 0 14px;color:#6c645a">${escapeHtml(date)}</p>
<p style="margin:0 0 14px"><strong>${escapeHtml(seller)}</strong>${settings.businessAbn ? `<br>ABN ${escapeHtml(formatAbn(settings.businessAbn))}` : ""}${settings.businessAddress ? `<br>${escapeHtml(settings.businessAddress)}` : ""}${settings.businessEmail ? `<br>${escapeHtml(settings.businessEmail)}` : ""}</p>
<p style="margin:0 0 14px">Billed to: ${escapeHtml(user.name || user.email)}${user.name ? ` (${escapeHtml(user.email)})` : ""}</p>
<table style="width:100%;border-collapse:collapse;border-top:1px solid #ddd;border-bottom:1px solid #ddd">
${itemRows}
${postage ? row("Postage", money(postage, cur)) : ""}
${gstRegistered ? row("Total price includes GST of", money(gst, cur)) : ""}
${row("Total paid", money(total, cur), true)}
</table>
<p style="margin:14px 0 0;font-size:13px;color:#6c645a">Paid by card. ${gstRegistered ? "Keep this email as your tax invoice." : "Keep this email as your receipt."} If something is not as described or does not work, reply to this email and we will put it right.</p>`;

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
