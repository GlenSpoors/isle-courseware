import { stripeId } from "@/payments-new/stripe-id";
import type { HydratedDocument } from "mongoose";
import type Stripe from "stripe";
import mongoose from "mongoose";
import InvoiceModel, { type InternalInvoice } from "@models/Invoice";
import { processPartRefund } from "@/lib/refund";

/** Finds the Stripe card payment behind a paid invoice. */
export async function paymentIntentFor(stripe: Stripe, invoice: InternalInvoice): Promise<string | undefined> {
    let paymentIntent: string | undefined = invoice.paymentIntentId;
    if (!paymentIntent) {
        const id: string = invoice.paymentProcessorTransactionId || "";
        if (id.startsWith("cs_")) {
            const session = await stripe.checkout.sessions.retrieve(id);
            paymentIntent = stripeId(session.payment_intent);
            // A subscription's first payment is on the invoice Stripe made for it, not on the session.
            const first = stripeId(session.invoice);
            if (!paymentIntent && first) {
                paymentIntent = stripeId((await stripe.invoices.retrieve(first)).payment_intent);
            }
        } else if (id.startsWith("in_")) {
            paymentIntent = stripeId((await stripe.invoices.retrieve(id)).payment_intent);
        }
    }
    return paymentIntent;
}

/**
 * Returns PART of a paid invoice to the card through Stripe and records the credit note for it (the buyer keeps access).
 * The caller has checked the amount is above zero and no more than is left.
 */
export async function refundPartThroughStripe(
    domainId: mongoose.Types.ObjectId,
    stripe: Stripe,
    invoice: HydratedDocument<InternalInvoice>,
    amount: number,
    reason?: string,
) {
    const before = invoice.refundedTotal || 0;
    const paymentIntent = await paymentIntentFor(stripe, invoice);
    if (!paymentIntent) throw new Error("Stripe has no card payment to refund for this invoice");
    const refund = await stripe.refunds.create({ payment_intent: paymentIntent, amount: Math.round(amount * 100), ...(invoice.cartId ? { metadata: { invoiceId: invoice.invoiceId } } : {}) });
    // Stripe may report the refund to us before we get here: then it is already recorded.
    const now = await InvoiceModel.findOne({ _id: invoice._id });
    if (now && ((now.refundedTotal || 0) >= before + amount - 0.004 || now.refundedAt)) return { invoiceId: invoice.invoiceId, refunded: amount, alreadyRecorded: true };
    await processPartRefund(domainId, invoice.invoiceId, amount, refund.id, reason);
    return { invoiceId: invoice.invoiceId, refunded: amount };
}
