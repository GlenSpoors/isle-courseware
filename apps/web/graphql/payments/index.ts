import type { HydratedDocument } from "mongoose";
import type Stripe from "stripe";
import type StripePayment from "@/payments-new/stripe-payment";
import type { InternalInvoice } from "@models/Invoice";
import { GraphQLFloat, GraphQLNonNull, GraphQLString } from "graphql";
import { GraphQLJSONObject } from "graphql-type-json";
import GQLContext from "@/models/GQLContext";
import DomainModel from "@models/Domain";
import InvoiceModel from "@models/Invoice";
import MembershipModel from "@models/Membership";
import PaymentPlanModel from "@models/PaymentPlan";
import UserModel from "@models/User";
import CourseModel from "@models/Course";
import { checkIfAuthenticated } from "@/lib/graphql";
import { checkPermission, roundMoney } from "@courselit/utils";
import constants from "@/config/constants";
import { getPaymentMethodFromSettings } from "@/payments-new";
import { processPartRefund, processRefund } from "@/lib/refund";
import { endIncludedAccess } from "@/lib/tier-access";
import { paymentIntentFor, refundPartThroughStripe } from "@/lib/stripe-refund";

const { permissions } = constants;

const assertCanSeePayments = (ctx: GQLContext) => {
    checkIfAuthenticated(ctx);
    if (!checkPermission(ctx.user.permissions, [permissions.manageSettings])) {
        throw new Error("You are not allowed to do this");
    }
};

/** Paid invoices, newest first, with who paid and for what (site managers only). */
async function getPaymentsList(ctx: GQLContext) {
    assertCanSeePayments(ctx);
    const invoices = await InvoiceModel
        .find({ domain: ctx.subdomain._id, status: "paid" })
        .sort({ createdAt: -1 })
        .limit(200);
    const memberships = await MembershipModel.find({
        domain: ctx.subdomain._id,
        membershipId: { $in: invoices.map((i) => i.membershipId) },
    });
    const byMembership = new Map(memberships.map((m) => [m.membershipId, m]));
    const users = await UserModel.find({
        domain: ctx.subdomain._id,
        userId: { $in: memberships.map((m) => m.userId) },
    });
    const byUser = new Map(users.map((u) => [u.userId, u]));
    const courses = await CourseModel.find({
        domain: ctx.subdomain._id,
        courseId: { $in: memberships.map((m) => m.entityId) },
    });
    const byCourse = new Map(courses.map((c) => [c.courseId, c]));
    const plans = await PaymentPlanModel.find({
        domain: ctx.subdomain._id,
        planId: { $in: memberships.map((m) => m.paymentPlanId).filter(Boolean) },
    });
    const planById = new Map(plans.map((p) => [p.planId, p]));
    return {
        invoices: invoices.map((i) => {
            const m = byMembership.get(i.membershipId);
            return {
                invoiceId: i.invoiceId,
                number: i.number && i.number !== "issuing" ? i.number : "",
                date: i.createdAt,
                amount: i.amount,
                currency: i.currencyISOCode,
                gst: i.gstAmount || 0,
                // Someone deleted since: the invoice keeps who paid and for what (lib/forget-person.ts).
                buyer: (m && byUser.get(m.userId)?.email) || i.buyer?.email || "",
                item: (m && byCourse.get(m.entityId)?.title) || i.itemName || "",
                inCart: !!i.cartId,
                processor: i.paymentProcessor,
                refunded: !!i.refundedAt,
                refundedTotal: i.refundedTotal || 0,
                refundable: i.refundedAt ? 0 : roundMoney(i.amount - (i.refundedTotal || 0)),
                partRefunds: (i.partRefunds || []).map((p) => ({ number: p.number, amount: p.amount, reason: p.reason || "" })),
                refundNumber: i.refundNumber || "",
                endsAt: m?.cancelAtPeriodEnd && m?.status === "active" ? m.accessUntil || null : null,
                endsSoon: !!(m?.cancelAtPeriodEnd && m?.status === "active"),
                // A subscription that is still running can be cancelled (with or without refunds).
                canCancel:
                    !!m?.subscriptionId &&
                    m.status === "active" &&
                    ["subscription", "emi"].includes(planById.get(m.paymentPlanId)?.type ?? ""),
                payments: memberships.length
                    ? invoices.filter((x) => x.membershipId === i.membershipId && !x.refundedAt).length
                    : 1,
            };
        }),
    };
}

async function stripeFor(ctx: GQLContext) {
    const domain = await DomainModel.findById(ctx.subdomain._id);
    if (!domain) throw new Error("The site was not found");
    const method = (await getPaymentMethodFromSettings(domain.settings, "stripe")) as StripePayment | null;
    if (!method) throw new Error("Stripe is not set up.");
    return method.stripe;
}

/** Returns one paid invoice's money to the card through Stripe and records the credit note (access ends). */
async function refundOne(ctx: GQLContext, stripe: Stripe, invoice: HydratedDocument<InternalInvoice>) {
    if (invoice.refundedAt) return false;
    if (invoice.paymentProcessor !== "stripe") {
        throw new Error("Only Stripe payments can be refunded from here");
    }
    const paymentIntent = await paymentIntentFor(stripe, invoice);
    if (!paymentIntent) throw new Error("Stripe has no card payment to refund for this invoice");
    // Items bought in one cart share a card payment: return only what is left of this one.
    await stripe.refunds.create({
        payment_intent: paymentIntent,
        ...(invoice.cartId
            ? { amount: Math.round((invoice.amount - (invoice.refundedTotal || 0)) * 100), metadata: { invoiceId: invoice.invoiceId, whole: "1" } }
            : {}),
    });
    await processRefund(ctx.subdomain._id, invoice.invoiceId);
    return true;
}

/** Returns PART of a paid invoice to the card (the buyer keeps access) and records a credit note for that amount. */
async function refundPart(ctx: GQLContext, invoiceId: string, amountIn: number, reason?: string) {
    assertCanSeePayments(ctx);
    const invoice = await InvoiceModel.findOne({ domain: ctx.subdomain._id, invoiceId, status: "paid" });
    if (!invoice) throw new Error("That payment was not found");
    if (invoice.refundedAt) throw new Error("This payment has already been refunded");
    if (invoice.paymentProcessor !== "stripe") throw new Error("Only Stripe payments can be refunded from here");
    const amount = roundMoney(Number(amountIn));
    const before = invoice.refundedTotal || 0;
    const left = roundMoney(invoice.amount - before);
    if (!(amount > 0)) throw new Error("Give an amount above zero");
    if (amount > left) throw new Error(`At most ${left.toFixed(2)} can still be refunded on this payment`);
    const stripe = await stripeFor(ctx);
    return refundPartThroughStripe(ctx.subdomain._id, stripe, invoice, amount, reason);
}

/** Refunds a paid invoice in full through Stripe, then records the credit note and ends access. */
async function refundInvoice(ctx: GQLContext, invoiceId: string) {
    assertCanSeePayments(ctx);
    const invoice = await InvoiceModel.findOne({
        domain: ctx.subdomain._id,
        invoiceId,
        status: "paid",
    });
    if (!invoice) throw new Error("That payment was not found");
    if (invoice.refundedAt) throw new Error("This payment has already been refunded");
    await refundOne(ctx, await stripeFor(ctx), invoice);
    return { invoiceId, refunded: true };
}

/**
 * The owner cancels someone's subscription by hand: it stops renewing at once and their access ends. `refund` says what
 * happens to the money: none (cancel only), last (this payment is returned) or all (every payment of this subscription).
 */
async function cancelSubscription(ctx: GQLContext, invoiceId: string, refund: string) {
    assertCanSeePayments(ctx);
    if (!["none", "last", "all", "period_end"].includes(refund)) throw new Error("Choose what to do about the money");
    const invoice = await InvoiceModel.findOne({ domain: ctx.subdomain._id, invoiceId, status: "paid" });
    if (!invoice) throw new Error("That payment was not found");
    const membership = await MembershipModel.findOne({ domain: ctx.subdomain._id, membershipId: invoice.membershipId });
    if (!membership?.subscriptionId) throw new Error("This payment is not part of a running subscription");
    const stripe = await stripeFor(ctx);
    if (refund === "period_end") {
        // Stop renewing but keep access until the period already paid for runs out; no refund.
        const sub = await stripe.subscriptions.update(membership.subscriptionId, { cancel_at_period_end: true });
        const end = sub.current_period_end ?? sub.cancel_at;
        membership.cancelAtPeriodEnd = true;
        if (end) membership.accessUntil = new Date(end * 1000);
        await membership.save();
        return { cancelled: false, scheduled: true, until: membership.accessUntil || null, refunded: 0 };
    }
    try {
        await stripe.subscriptions.cancel(membership.subscriptionId);
    } catch (e: any) {
        // Already cancelled in Stripe: carry on with our own records.
        if (!/canceled|resource_missing|No such subscription/i.test(String(e?.message))) throw e;
    }
    membership.status = "expired";
    await membership.save();
    await endIncludedAccess(ctx.subdomain._id, membership);
    let refunded = 0;
    if (refund !== "none") {
        const paid = await InvoiceModel
            .find({ domain: ctx.subdomain._id, membershipId: membership.membershipId, status: "paid", refundedAt: { $exists: false } })
            .sort({ createdAt: -1 });
        const toRefund = refund === "all" ? paid : paid.filter((p) => p.invoiceId === invoiceId);
        for (const p of toRefund) {
            if (await refundOne(ctx, stripe, p)) refunded += 1;
        }
    }
    return { cancelled: true, refunded };
}

export default {
    queries: {
        getPaymentsList: {
            type: GraphQLJSONObject,
            resolve: (_: unknown, __: unknown, ctx: GQLContext) => getPaymentsList(ctx),
        },
    },
    mutations: {
        cancelSubscription: {
            type: GraphQLJSONObject,
            args: {
                invoiceId: { type: new GraphQLNonNull(GraphQLString) },
                refund: { type: new GraphQLNonNull(GraphQLString) },
            },
            resolve: (_: unknown, { invoiceId, refund }: { invoiceId: string; refund: string }, ctx: GQLContext) => cancelSubscription(ctx, invoiceId, refund),
        },
        refundPart: {
            type: GraphQLJSONObject,
            args: {
                invoiceId: { type: new GraphQLNonNull(GraphQLString) },
                amount: { type: new GraphQLNonNull(GraphQLFloat) },
                reason: { type: GraphQLString },
            },
            resolve: (_: unknown, { invoiceId, amount, reason }: { invoiceId: string; amount: number; reason?: string }, ctx: GQLContext) => refundPart(ctx, invoiceId, amount, reason),
        },
        refundInvoice: {
            type: GraphQLJSONObject,
            args: { invoiceId: { type: new GraphQLNonNull(GraphQLString) } },
            resolve: (_: unknown, { invoiceId }: { invoiceId: string }, ctx: GQLContext) => refundInvoice(ctx, invoiceId),
        },
    },
};
