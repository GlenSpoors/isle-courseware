import { stripeId } from "@/payments-new/stripe-id";
import type Stripe from "stripe";
import type { Domain } from "@models/Domain";
import type { InternalOrder } from "@models/Order";
import type { InternalInvoice } from "@models/Invoice";
import type { InternalCourse } from "@models/Course";
import type { InternalMembership } from "@courselit/orm-models";
import { countryOf, roundMoney } from "@courselit/utils";
import { Constants } from "@courselit/common-models";
import InvoiceModel from "@models/Invoice";
import MembershipModel from "@models/Membership";
import PaymentPlanModel from "@models/PaymentPlan";
import { activateMembership } from "@/app/api/payment/helpers";
import { issueTaxInvoice } from "@/lib/tax-invoice";
import { createOrder, sendOrderEmails } from "@/lib/physical-order";
import { processPartRefund, processRefund } from "@/lib/refund";
import { cartPostage } from "@/lib/cart";
import CourseModel from "@models/Course";


/**
 * A paid cart checkout: marks each of its invoices paid (shares of any discount, postage on the first posted item),
 * gives access, makes the orders to pack and sends one confirmation and one tax invoice. Safe to repeat.
 */
export async function completeCartPayment(domain: Domain, session: Stripe.Checkout.Session) {
    const cartId = session.metadata?.cartId;
    if (!cartId) return false;
    const invoices = await InvoiceModel
        .find({ domain: domain._id, cartId })
        .sort({ _id: 1 });
    if (!invoices.length) return false;

    const total = Math.round(Number(session.amount_total || 0)) / 100;
    const shipping =
        Math.round(Number(session.total_details?.amount_shipping || 0)) / 100;
    const goods = roundMoney(total - shipping);
    const listed = roundMoney(
        invoices.reduce((sum, i) => sum + (i.listAmount ?? i.amount), 0),
    );
    const courses = new Map<string, InternalCourse | null>();
    const memberships = new Map<string, InternalMembership | null>();
    for (const invoice of invoices) {
        const membership = await MembershipModel.findOne({
            domain: domain._id,
            membershipId: invoice.membershipId,
        });
        if (!membership) continue;
        memberships.set(invoice.invoiceId, membership);
        courses.set(
            invoice.invoiceId,
            await CourseModel.findOne({
                domain: domain._id,
                courseId: membership.entityId,
            }),
        );
    }
    const posted = invoices.find(
        (i) => courses.get(i.invoiceId)?.details?.physical?.enabled,
    );

    // A discount code lowers the total: each invoice takes its share, the last one the odd cent.
    let given = 0;
    for (let n = 0; n < invoices.length; n++) {
        const invoice = invoices[n];
        const list = invoice.listAmount ?? invoice.amount;
        const share =
            n === invoices.length - 1
                ? roundMoney(goods - given)
                : roundMoney(listed ? (list * goods) / listed : 0);
        given = roundMoney(given + share);
        const carries = posted && posted.invoiceId === invoice.invoiceId;
        await InvoiceModel.updateOne(
            { _id: invoice._id, status: Constants.InvoiceStatus.PENDING },
            {
                $set: {
                    status: Constants.InvoiceStatus.PAID,
                    amount: carries ? roundMoney(share + shipping) : share,
                    ...(carries ? { shippingAmount: shipping } : {}),
                    paymentProcessorTransactionId: session.id,
                    ...(session.payment_intent
                        ? { paymentIntentId: session.payment_intent }
                        : {}),
                },
            },
        );
    }

    // Overseas address but only the postage within the home country was paid: flag the orders for a look.
    const world = cartPostage(
        Array.from(courses.values())
            .map((c) => c?.details?.physical)
            .filter((p) => p?.enabled),
        domain.settings?.cartPostage || "highest",
    ).world;
    const orders: { order: InternalOrder; course: InternalCourse | null }[] = [];
    let userId = "";
    for (const invoice of invoices) {
        const membership = memberships.get(invoice.invoiceId);
        if (!membership) continue;
        userId = membership.userId;
        const customer = session.customer;
        if (typeof customer === "string" && !membership.stripeCustomerId) {
            membership.stripeCustomerId = customer;
            await membership.save();
        }
        const plan = await PaymentPlanModel.findOne({
            domain: domain._id,
            planId: membership.paymentPlanId,
            internal: false,
        });
        await activateMembership(domain, membership, plan);
        if (courses.get(invoice.invoiceId)?.details?.physical?.enabled) {
            const made = await createOrder(domain._id, invoice.invoiceId, session, {
                shippingPaid:
                    posted?.invoiceId === invoice.invoiceId ? shipping : 0,
                underpaid: (country) =>
                    country !== countryOf(domain.settings).code && world !== null && shipping < world,
                cartId,
            });
            if (made) orders.push(made);
        }
    }
    if (orders.length) await sendOrderEmails(domain._id, userId, orders);
    await issueTaxInvoice(
        domain._id,
        invoices.map((i) => i.invoiceId),
    );
    return true;
}

const refundedSoFar = (i: InternalInvoice) => (i.refundedAt ? i.amount : i.refundedTotal || 0);

/**
 * Stripe reports money returned on a cart payment. Refunds made in Isle Courseware name the item they are for. One made in
 * Stripe's own dashboard does not: a full refund undoes every item; a part refund is recorded against the item that
 * matches it, else the one with the most left.
 */
export async function recordCartRefund(
    domain: Domain,
    invoiceIds: string[],
    charge: Stripe.Charge,
    stripe: Stripe,
) {
    const paymentIntent = stripeId(charge.payment_intent);
    if (!paymentIntent) return;
    const refunds = await stripe.refunds.list({
        payment_intent: paymentIntent,
        limit: 100,
    });
    // Refunds made item by item record themselves first, so their credit notes carry the right amounts. A whole one
    // goes the same way as in Isle Courseware itself, so the two can never both write a credit note.
    for (const r of refunds.data.slice().reverse()) {
        const id = r.metadata?.invoiceId;
        if (!id || r.status === "failed" || r.status === "canceled") continue;
        if (r.metadata?.whole) await processRefund(domain._id, id);
        else
            await processPartRefund(domain._id, id, r.amount / 100, r.id);
    }
    if (charge.amount_refunded >= charge.amount) {
        for (const id of invoiceIds) await processRefund(domain._id, id);
        return;
    }
    const load = () =>
        InvoiceModel.find({
            domain: domain._id,
            invoiceId: { $in: invoiceIds },
        });
    let unrecorded = roundMoney(
        charge.amount_refunded / 100 -
            (await load()).reduce((s, i) => s + refundedSoFar(i), 0),
    );
    for (let guard = 0; unrecorded > 0.004 && guard < invoiceIds.length; guard++) {
        const open = (await load())
            .map((i) => ({ i, left: roundMoney(i.amount - refundedSoFar(i)) }))
            .filter((x) => x.left > 0)
            .sort((a, b) => b.left - a.left);
        const target =
            open.find((x) => Math.abs(x.left - unrecorded) < 0.005) ?? open[0];
        if (!target) break;
        const amount = Math.min(unrecorded, target.left);
        await processPartRefund(
            domain._id,
            target.i.invoiceId,
            amount,
            `charge:${charge.id}:${charge.amount_refunded}:${target.i.invoiceId}`,
        );
        unrecorded = roundMoney(unrecorded - amount);
    }
}
