import MembershipModel from "@models/Membership";
import UserModel from "@models/User";
import CourseModel from "@models/Course";
import CommunityModel from "@models/Community";
import { addMailJob } from "@/services/queue";
import { brandedEmail, emailButton, escapeHtml } from "@/lib/email-brand";
import { getEmailFrom } from "@courselit/utils";
import { businessTimeZone } from "@courselit/common-logic";
import { error } from "@/services/logger";

const money = (cents: number, currency: string) => `${(currency || "aud").toUpperCase() === "AUD" ? "A$" : ""}${(cents / 100).toFixed(2)}${(currency || "aud").toUpperCase() === "AUD" ? "" : " " + (currency || "").toUpperCase()}`;

/**
 * A subscription renewal payment failed (Stripe `invoice.payment_failed`): tell the buyer, with a link to update their card
 * (My content has the Manage subscription button), and tell the owner. Stripe retries on its own; access carries on until
 * Stripe gives up and ends the subscription (`customer.subscription.deleted`). One email per failed attempt, once even if the
 * event is repeated. Returns true if a notice was sent.
 */
export async function notifyPaymentFailed(domain: any, invoice: any, origin: string): Promise<boolean> {
    try {
        const subscriptionId: string | undefined = invoice?.subscription;
        if (!subscriptionId) return false;
        const membership: any = await (MembershipModel as any).findOne({ domain: domain._id, subscriptionId });
        if (!membership) return false;
        const attempt = Number(invoice.attempt_count) || 1;
        const key = `${invoice.id}:${attempt}`;
        const claimed = await (MembershipModel as any).updateOne(
            { _id: membership._id, paymentFailedNotices: { $ne: key } },
            { $push: { paymentFailedNotices: key } },
        );
        if (!claimed.modifiedCount) return false;

        const user: any = await (UserModel as any).findOne({ domain: domain._id, userId: membership.userId });
        let item = "your subscription";
        if (membership.entityType === "community") {
            const c: any = await (CommunityModel as any).findOne({ domain: domain._id, communityId: membership.entityId });
            item = c?.name || item;
        } else {
            const c: any = await (CourseModel as any).findOne({ domain: domain._id, courseId: membership.entityId });
            item = c?.title || item;
        }
        const settings = domain.settings || {};
        const siteTitle = settings.title || domain.name;
        const amount = money(invoice.amount_due ?? invoice.amount_remaining ?? 0, invoice.currency);
        const next = invoice.next_payment_attempt
            ? new Date(invoice.next_payment_attempt * 1000).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: businessTimeZone() })
            : null;
        const from = getEmailFrom({ name: siteTitle, email: process.env.EMAIL_FROM || "" });
        const link = `${origin}/dashboard/my-content/products`;

        if (user?.email) {
            const bodyHtml = `<h2 style="margin:0 0 10px">Your payment did not go through</h2>
<p style="margin:0 0 12px">We could not take ${escapeHtml(amount)} for <strong>${escapeHtml(item)}</strong>. This is usually an expired card or not enough funds.</p>
<p style="margin:0 0 12px">${next ? `We will try again on ${escapeHtml(next)}. ` : "This was the last automatic attempt, so the subscription may end soon. "}You keep your access for now. To fix it, update your card:</p>
${emailButton(link, "Update your card")}
<p style="margin:14px 0 0;font-size:13px;color:#6c645a">Sign in, open <em>My content</em> and press <em>Manage subscription</em>.</p>`;
            await addMailJob({
                to: [user.email],
                subject: `Your payment for ${item} did not go through`,
                body: brandedEmail({ siteTitle, bodyHtml }),
                from,
            });
        }
        const owner = settings.businessEmail || domain.email;
        if (owner) {
            await addMailJob({
                to: [owner],
                subject: `Subscription payment failed: ${user?.email || "a member"}`,
                body: brandedEmail({
                    siteTitle,
                    bodyHtml: `<p style="margin:0">A renewal payment of ${escapeHtml(amount)} for <strong>${escapeHtml(item)}</strong> failed for ${escapeHtml(user?.email || "a member")} (attempt ${attempt}${next ? `, next try ${escapeHtml(next)}` : ", no more automatic tries"}). The member has been emailed a link to update their card. Their access continues until Stripe ends the subscription.</p>`,
                }),
                from,
            });
        }
        return true;
    } catch (e: any) {
        error(`Could not send a payment-failed notice: ${e.message}`, {});
        return false;
    }
}
