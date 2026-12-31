/**
 * Moving a subscriber from one plan of a membership to another (up, down, or monthly to yearly). Stripe is told the new
 * price, the person's included products follow the new plan (anything in both plans is left untouched, progress and all),
 * and they are emailed.
 */
import type { Membership, PaymentPlan } from "@courselit/common-models";
import type StripePayment from "@/payments-new/stripe-payment";
import type { Domain } from "@models/Domain";
import mongoose from "mongoose";
import { Constants } from "@courselit/common-models";
import CommunityModel from "@models/Community";
import DomainModel from "@models/Domain";
import MembershipModel from "@models/Membership";
import PaymentPlanModel from "@models/PaymentPlan";
import ActivityModel from "@models/Activity";
import UserModel from "@models/User";
import { grantIncludedAccess, includedProductIds } from "@/lib/tier-access";
import { getPaymentMethodFromSettings } from "@/payments-new";
import { addMailJob } from "@/services/queue";
import {
    brandedEmail,
    escapeHtml,
    getEmailFrom,
    planPriceText,
} from "@courselit/utils";
import { error } from "@/services/logger";

export const planAmount = (plan: PaymentPlan | null | undefined): number => Number(plan?.subscriptionYearlyAmount || plan?.subscriptionMonthlyAmount || 0);
export const planInterval = (plan: PaymentPlan | null | undefined): "month" | "year" => (plan?.subscriptionYearlyAmount ? "year" : "month");

export async function changePlan({
    domain,
    membershipId,
    planId,
    chargeNow,
}: {
    domain: mongoose.Types.ObjectId;
    membershipId: string;
    planId: string;
    // true: Stripe charges or credits the difference now. false: the new price starts at the next payment.
    chargeNow: boolean;
}) {
    const membership = await MembershipModel.findOne({ domain, membershipId, entityType: "community" });
    if (!membership || membership.status !== Constants.MembershipStatus.ACTIVE) throw new Error("That is not a running membership.");
    if (membership.isIncludedInPlan) throw new Error("That access comes with another plan; move that one instead.");
    if (membership.cancelAtPeriodEnd) throw new Error("This subscription is set to end; it cannot be moved.");
    const before = await PaymentPlanModel.findOne({ domain, planId: membership.paymentPlanId });
    const after = await PaymentPlanModel.findOne({ domain, planId, entityType: "community", entityId: membership.entityId, archived: false });
    if (!after) throw new Error("Choose a plan of the same membership.");
    if (after.planId === membership.paymentPlanId) throw new Error("They are already on that plan.");
    if (after.type !== Constants.PaymentPlanType.SUBSCRIPTION) throw new Error("People can only be moved to a monthly or yearly plan.");
    if (before && before.type !== Constants.PaymentPlanType.SUBSCRIPTION) throw new Error("Only monthly or yearly subscribers can be moved.");

    const site = await DomainModel.findById(domain);
    if (!site) throw new Error("The site was not found");
    // A paying subscriber: Stripe first, so nothing here changes if the card is declined or Stripe refuses.
    if (membership.subscriptionId) {
        const method = (await getPaymentMethodFromSettings(site.settings, "stripe")) as StripePayment | null;
        if (!method?.changeSubscription) throw new Error("Stripe is not set up.");
        const community = await CommunityModel.findOne({ domain, communityId: membership.entityId });
        await method.changeSubscription(membership.subscriptionId, {
            amount: planAmount(after),
            interval: planInterval(after),
            chargeNow,
            productId: `plan_${after.planId}`,
            productName: `${community?.name || "Membership"}: ${after.name}`,
        });
    }

    const keep = new Set(await includedProductIds(domain, after));
    membership.paymentPlanId = after.planId;
    await membership.save();

    // Included products follow the plan: those in both stay as they are; those only in the old plan go.
    if (before) {
        const held = await MembershipModel.find({ domain, userId: membership.userId, paymentPlanId: before.planId, entityType: "course", isIncludedInPlan: true });
        for (const m of held) {
            if (keep.has(m.entityId)) {
                await MembershipModel.updateOne({ _id: m._id }, { $set: { paymentPlanId: after.planId } });
            } else {
                await ActivityModel.deleteMany({ domain, userId: membership.userId, "metadata.isIncludedInPlan": true, "metadata.paymentPlanId": before.planId, entityId: m.entityId });
                await MembershipModel.deleteOne({ _id: m._id });
            }
        }
    }
    await grantIncludedAccess({ domain, userId: membership.userId, plan: after, sessionId: membership.sessionId });
    await tellMember(site, membership, before, after, chargeNow);
    return { membershipId, planId: after.planId, billed: !!membership.subscriptionId };
}

async function tellMember(site: Domain, membership: Membership, before: PaymentPlan | null, after: PaymentPlan, chargeNow: boolean) {
    try {
        const user = await UserModel.findOne({ domain: site._id, userId: membership.userId });
        if (!user?.email) return;
        const community = await CommunityModel.findOne({ domain: site._id, communityId: membership.entityId });
        const title = site.settings?.title || site.name;
        const money = !membership.subscriptionId
            ? ""
            : chargeNow
              ? "Any difference for the rest of the current period is charged to your card, or kept as credit against your next payments."
              : planInterval(before) === planInterval(after)
                ? "Nothing is charged today: the new price starts with your next payment."
                : "Your new billing period starts today.";
        await addMailJob({
            to: [user.email],
            subject: `Your ${community?.name || "membership"} plan has changed`,
            body: brandedEmail({
                siteTitle: title,
                bodyHtml: `<p style="margin:0 0 10px">Your plan for <strong>${escapeHtml(community?.name || "your membership")}</strong> is now <strong>${escapeHtml(after.name)}</strong>${membership.subscriptionId ? ` (${escapeHtml(planPriceText(after, site.settings?.currencyISOCode || "aud"))})` : ""}${before ? `, instead of ${escapeHtml(before.name)}` : ""}.</p>${money ? `<p style="margin:0 0 10px">${escapeHtml(money)}</p>` : ""}<p style="margin:0;color:#6c645a">What your plan includes is in My content. If this is not what you asked for, reply to this email.</p>`,
            }),
            from: getEmailFrom({ name: title, email: process.env.EMAIL_FROM || "" }),
        });
    } catch (e: any) {
        error(`Could not tell a member about their plan change: ${e.message}`, {});
    }
}
