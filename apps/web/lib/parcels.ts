import { stripeId } from "@/payments-new/stripe-id";
import type Stripe from "stripe";
import type StripePayment from "@/payments-new/stripe-payment";
import type { Domain } from "@models/Domain";
import crypto from "crypto";
import mongoose from "mongoose";
import OrderModel from "@models/Order";
import ParcelModel, { InternalParcel } from "@models/Parcel";
import InvoiceModel from "@models/Invoice";
import UserModel from "@models/User";
import DomainModel from "@models/Domain";
import { getPaymentMethodFromSettings } from "@/payments-new";
import { refundPartThroughStripe } from "@/lib/stripe-refund";
import { issueTaxInvoice } from "@/lib/tax-invoice";
import { addMailJob } from "@/services/queue";
import {
    brandedEmail,
    escapeHtml,
    formatMoney,
    getEmailFrom,
    roundMoney,
} from "@courselit/utils";
import { error } from "@/services/logger";
import { timingSafeEqualStrings } from "@/lib/inbound-email/provider-utils";
import {
    addressKey,
    MAX_PARCEL_ORDERS,
    MAX_PARCELS,
    parcelMessageHtml,
    postageDifference,
    splitRefund,
} from "@/lib/parcels-core";

const OPEN = ["to-pack", "packed"];

/** The address the buyer pays extra postage at (it makes a fresh Stripe checkout each time it is opened). */
export const payUrl = (origin: string, parcel: Pick<InternalParcel, "parcelId" | "extra">) =>
    `${origin.replace(/\/+$/, "")}/api/postage/${encodeURIComponent(parcel.parcelId)}?token=${encodeURIComponent(parcel.extra?.token || "")}`;

/** True when nothing has been paid or refunded on this parcel, so it can be planned again or undone. */
const untouched = (p: Pick<InternalParcel, "refunded" | "extra">) => !(p.refunded > 0) && p.extra?.status !== "paid";

export interface PlanInput {
    orderIds: string[];
    parcels: number;
    postage: number;
    action: string;
    email: boolean;
    subject: string;
    message: string;
}

/**
 * Puts one buyer's open orders to one address into a parcel plan: how many parcels and what posting costs. The
 * difference from what was paid is refunded to the card(s), asked for by a payment link, or left (the shop covers or
 * keeps it). The buyer is emailed the owner's own words when asked to.
 */
export async function planParcel(domainId: mongoose.Types.ObjectId, origin: string, input: PlanInput) {
    const ids = Array.from(new Set((input.orderIds || []).map(String)));
    if (!ids.length || ids.length > MAX_PARCEL_ORDERS) throw new Error(`Choose 1 to ${MAX_PARCEL_ORDERS} orders`);
    const parcels = Math.floor(Number(input.parcels));
    if (!(parcels >= 1 && parcels <= MAX_PARCELS)) throw new Error(`Give 1 to ${MAX_PARCELS} parcels`);
    const postage = roundMoney(Number(input.postage));
    if (!(postage >= 0 && postage <= 10000)) throw new Error("Give the postage it costs, in dollars");
    if (!["none", "refund", "ask"].includes(input.action)) throw new Error("Unknown choice");

    const orders = await OrderModel.find({ domain: domainId, orderId: { $in: ids } });
    if (orders.length !== ids.length) throw new Error("An order was not found");
    if (orders.some((o) => !OPEN.includes(o.status))) throw new Error("Only orders not yet sent can be put in a parcel");
    if (new Set(orders.map((o) => o.userId)).size > 1) throw new Error("Only one buyer's orders can go in one parcel");
    const key = addressKey(orders[0].shipTo);
    if (!key || orders.some((o) => addressKey(o.shipTo) !== key)) throw new Error("These orders do not go to the same address");

    // Orders already planned: only while nothing was paid or refunded on that plan, which is then replaced.
    const before = await ParcelModel.find({ domain: domainId, parcelId: { $in: orders.flatMap((o) => o.parcelId ?? []) } });
    if (before.some((p) => !untouched(p))) throw new Error("Money has already been paid or refunded on one of these parcels: it can't be planned again");

    const paid = roundMoney(orders.reduce((s, o) => s + (Number(o.shippingPaid) || 0), 0));
    const diff = postageDifference(postage, paid);
    if (input.action === "refund" && !(diff < 0)) throw new Error("There is nothing to refund: the postage is not less than was paid");
    if (input.action === "ask" && !(diff > 0)) throw new Error("There is nothing to ask for: the postage is not more than was paid");

    const domain = await DomainModel.findById(domainId);
    if (!domain) throw new Error("The site was not found");
    const buyer = await UserModel.findOne({ domain: domainId, userId: orders[0].userId });
    if (input.email && !buyer?.email) throw new Error("This buyer has no email address");

    // Refunds first: if Stripe refuses, nothing else changes.
    const refunds: { invoiceId: string; amount: number }[] = [];
    if (input.action === "refund") {
        const invoices = await InvoiceModel.find({ domain: domainId, invoiceId: { $in: orders.map((o) => o.invoiceId) }, status: "paid" });
        const byId = new Map(invoices.map((i) => [i.invoiceId, i]));
        const shares = splitRefund(
            -diff,
            orders
                .map((o) => {
                    const inv = byId.get(o.invoiceId);
                    if (!inv || inv.refundedAt || inv.paymentProcessor !== "stripe") return null;
                    return { invoiceId: o.invoiceId, postage: Number(o.shippingPaid) || 0, refundable: roundMoney(inv.amount - (inv.refundedTotal || 0)) };
                })
                .filter((x) => x !== null),
        );
        if (!shares.length) throw new Error("The postage paid on these orders can't be refunded from here (not a card payment through Stripe, or already refunded)");
        const method = (await getPaymentMethodFromSettings(domain.settings, "stripe")) as StripePayment | null;
        if (!method) throw new Error("Stripe is not set up.");
        for (const part of shares) {
            const inv = byId.get(part.invoiceId);
            if (!inv) continue;
            await refundPartThroughStripe(domainId, method.stripe, inv, part.amount, parcels === 1 && orders.length > 1 ? "Postage: orders combined into one parcel" : "Postage: less than was paid");
            refunds.push(part);
        }
    }

    for (const p of before) await ParcelModel.deleteOne({ _id: p._id });
    const plan: Partial<InternalParcel> = {
        domain: domainId,
        userId: orders[0].userId,
        orderIds: ids,
        parcels,
        postage,
        paid,
        action: input.action as InternalParcel["action"],
        ...(input.action === "ask"
            ? { extra: { amount: diff, status: "asked", token: crypto.randomBytes(24).toString("hex"), askedAt: new Date() } }
            : {}),
        ...(refunds.length ? { refunds, refunded: roundMoney(refunds.reduce((s, r) => s + r.amount, 0)) } : {}),
    };
    const parcel = await ParcelModel.create(plan);
    await OrderModel.updateMany({ domain: domainId, orderId: { $in: ids } }, { $set: { parcelId: parcel.parcelId } });
    // Orders left behind by a replaced plan go back to being on their own.
    const dropped = before.flatMap((p) => p.orderIds).filter((id: string) => !ids.includes(id));
    if (dropped.length) await OrderModel.updateMany({ domain: domainId, orderId: { $in: dropped } }, { $unset: { parcelId: 1 } });

    if (input.email && buyer) {
        const subject = String(input.subject || "").trim().slice(0, 150) || "About your order";
        const message = String(input.message || "").slice(0, 5000);
        const title = domain.settings?.title || domain.name || "";
        await addMailJob({
            to: [buyer.email],
            subject,
            body: brandedEmail({
                siteTitle: title,
                siteUrl: origin,
                bodyHtml: parcelMessageHtml(message, input.action === "ask" ? payUrl(origin, parcel) : "", escapeHtml),
            }),
            from: getEmailFrom({ name: title, email: process.env.EMAIL_FROM || "" }),
        });
        await ParcelModel.updateOne({ _id: parcel._id }, { $set: { subject, message, emailedAt: new Date() } });
    }
    return parcel.parcelId;
}

/** Undoes a parcel plan while nothing was paid or refunded on it (an unpaid payment link stops working). */
export async function cancelParcel(domainId: mongoose.Types.ObjectId, parcelId: string) {
    const parcel = await ParcelModel.findOne({ domain: domainId, parcelId });
    if (!parcel) throw new Error("Parcel not found");
    if (!untouched(parcel)) throw new Error("Money has already been paid or refunded on this parcel: it can't be undone here");
    await OrderModel.updateMany({ domain: domainId, parcelId }, { $unset: { parcelId: 1 } });
    await ParcelModel.deleteOne({ _id: parcel._id });
    return parcelId;
}

/** The owner covers the extra postage after all: the payment link stops working. */
export async function waiveExtra(domainId: mongoose.Types.ObjectId, parcelId: string) {
    const r = await ParcelModel.updateOne({ domain: domainId, parcelId, "extra.status": "asked" }, { $set: { "extra.status": "cancelled", action: "none" } });
    if (!r.modifiedCount) throw new Error("There is no unpaid request for extra postage on this parcel");
    return parcelId;
}

/** For the pay link: the parcel when the token matches, else null. */
export async function parcelForToken(domainId: mongoose.Types.ObjectId, parcelId: string, token: string) {
    const parcel = await ParcelModel.findOne({ domain: domainId, parcelId });
    const want = String(parcel?.extra?.token || "");
    if (!parcel || !want) return null;
    return timingSafeEqualStrings(want, String(token || "")) ? parcel : null;
}

/** A fresh Stripe checkout for the extra postage on a parcel. */
export async function extraPostageCheckout(domain: Domain, parcel: InternalParcel, origin: string) {
    const method = (await getPaymentMethodFromSettings(domain.settings, "stripe")) as StripePayment | null;
    const buyer = await UserModel.findOne({ domain: domain._id, userId: parcel.userId });
    const back = payUrl(origin, parcel);
    const currency = domain.settings.currencyISOCode;
    const extra = parcel.extra?.amount;
    if (!method || !currency) throw new Error("Stripe is not set up.");
    if (!extra) throw new Error("No extra postage is owed on this parcel");
    const session = await method.stripe.checkout.sessions.create({
        payment_method_types: ["card"],
        mode: "payment",
        line_items: [
            {
                price_data: {
                    currency,
                    product_data: { name: parcel.parcels > 1 ? `Extra postage (${parcel.parcels} parcels)` : "Extra postage" },
                    unit_amount: Math.round(extra * 100),
                },
                quantity: 1,
            },
        ],
        ...(buyer?.email ? { customer_email: buyer.email } : {}),
        success_url: `${back}&done=1`,
        cancel_url: back,
        metadata: { parcelId: parcel.parcelId, currencyISOCode: currency },
    });
    return session.url as string;
}

/**
 * Stripe says extra postage was paid: records it as a payment of its own on the buyer's first order in the parcel
 * (marked postage only, so refunding it never ends access), sends the tax invoice and tells the owner. Safe to repeat.
 */
export async function completeExtraPostage(domain: Domain, session: Stripe.Checkout.Session) {
    const parcel = await ParcelModel.findOne({ domain: domain._id, parcelId: session.metadata?.parcelId });
    if (!parcel) return false;
    if (parcel.extra?.status === "paid") return true;
    const paid = Math.round(Number(session.amount_total || 0)) / 100;
    if (!parcel.extra || paid + 0.004 < (parcel.extra.amount ?? 0)) {
        error("Extra postage paid does not match what was asked", { parcelId: parcel.parcelId, paid });
    }
    const claimed = await ParcelModel.updateOne(
        { _id: parcel._id, "extra.status": { $ne: "paid" } },
        { $set: { "extra.status": "paid", "extra.paidAt": new Date() } },
    );
    if (!claimed.modifiedCount) return true;
    const first = await OrderModel.findOne({ domain: domain._id, orderId: parcel.orderIds[0] });
    const original = first ? await InvoiceModel.findOne({ domain: domain._id, invoiceId: first.invoiceId }) : null;
    if (original) {
        const invoice = await InvoiceModel.create({
            domain: domain._id,
            membershipId: original.membershipId,
            membershipSessionId: original.membershipSessionId,
            amount: paid,
            shippingAmount: paid,
            postageOnly: true,
            status: "paid",
            paymentProcessor: "stripe",
            paymentProcessorTransactionId: session.id,
            paymentIntentId: stripeId(session.payment_intent),
            currencyISOCode: session.metadata?.currencyISOCode || original.currencyISOCode,
        });
        await ParcelModel.updateOne({ _id: parcel._id }, { $set: { "extra.invoiceId": invoice.invoiceId } });
        await issueTaxInvoice(domain._id, invoice.invoiceId);
    }
    try {
        const to = domain.settings?.businessEmail || domain.email;
        const buyer = await UserModel.findOne({ domain: domain._id, userId: parcel.userId });
        if (to) {
            await addMailJob({
                to: [to],
                subject: `Extra postage paid: ${formatMoney(paid, session.metadata?.currencyISOCode || domain.settings.currencyISOCode)}`,
                body: brandedEmail({
                    siteTitle: domain.settings?.title || "",
                    bodyHtml: `<p style="margin:0 0 10px">${escapeHtml(buyer?.email || "A buyer")} paid ${formatMoney(paid, session.metadata?.currencyISOCode || domain.settings.currencyISOCode)} extra postage for ${parcel.orderIds.length > 1 ? `${parcel.orderIds.length} orders` : "an order"} going in ${parcel.parcels} parcel${parcel.parcels > 1 ? "s" : ""}. It can be sent now (Orders page).</p>`,
                }),
                from: getEmailFrom({ name: domain.settings?.title || domain.name, email: process.env.EMAIL_FROM || "" }),
            });
        }
    } catch (e: any) {
        error(`Could not tell the owner about extra postage: ${e.message}`, { parcelId: parcel.parcelId });
    }
    return true;
}
