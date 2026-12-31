import { roundMoney } from "@courselit/utils";
import { NextRequest } from "next/server";
import DomainModel, { Domain } from "@models/Domain";
import MembershipModel from "@models/Membership";
import { getPaymentMethod } from "@/payments-new";
import {
    Constants,
    PaymentPlan,
} from "@courselit/common-models";
import PaymentPlanModel from "@models/PaymentPlan";
import InvoiceModel from "@models/Invoice";
import { error } from "@/services/logger";
import mongoose from "mongoose";
import type Stripe from "stripe";
import type { InternalMembership } from "@courselit/orm-models";
import Payment, { type PaymentNotice } from "@/payments-new/payment";
import { activateMembership } from "../helpers";
import { issueTaxInvoice } from "@/lib/tax-invoice";
import { processPartRefund, processRefund } from "@/lib/refund";
import { notifyPaymentFailed } from "@/lib/payment-failed";
import { recordPhysicalOrder } from "@/lib/physical-order";
import { endIncludedAccess } from "@/lib/tier-access";
import { completeCartPayment, recordCartRefund } from "@/lib/cart-payment";
import { completeExtraPostage } from "@/lib/parcels";

export async function POST(req: NextRequest) {
    try {
        const rawBody = await req.text();
        let body: PaymentNotice | null = JSON.parse(rawBody);
        const domainName = req.headers.get("domain");

        const domain = await getDomain(domainName);
        if (!domain) {
            return Response.json(
                { message: "Domain not found" },
                { status: 404 },
            );
        }

        const paymentMethod = await getPaymentMethod(domain._id.toString());
        if (!paymentMethod) {
            return Response.json({ message: "Payment method not found" });
        }

        // Providers that sign their webhooks (Stripe) must prove the message is theirs before anything is activated.
        const provider: Payment = paymentMethod;
        if (provider.verifyWebhook) {
            try {
                body = await provider.verifyWebhook(rawBody, req.headers);
            } catch (e: any) {
                error(`Payment webhook refused: ${e.message}`, {
                    domain: req.headers.get("domain"),
                });
                return Response.json(
                    { message: "Signature check failed" },
                    { status: 400 },
                );
            }
        }

        // A subscription ended in Stripe (cancelled there, or after failed payments): access ends here too.
        if (body?.type === "customer.subscription.deleted") {
            const subscriptionId = body?.data?.object?.id;
            if (subscriptionId) {
                const ended = await MembershipModel.findOne({ domain: domain._id, subscriptionId });
                if (ended) {
                    ended.status = Constants.MembershipStatus.EXPIRED;
                    await ended.save();
                    await endIncludedAccess(domain._id, ended);
                }
            }
            return Response.json({ message: "subscription ended" });
        }

        // A refund made in Stripe's dashboard: record it here too (credit note, access ends). Repeats do nothing.
        if (body?.type === "charge.refunded") {
            const pi = body?.data?.object?.payment_intent;
            const chargeInvoice = body?.data?.object?.invoice;
            const refundedInvoice =
                pi || chargeInvoice
                    ? await InvoiceModel.findOne({
                          domain: domain._id,
                          $or: [
                              ...(pi ? [{ paymentIntentId: pi }] : []),
                              ...(chargeInvoice
                                  ? [{ stripeInvoiceId: chargeInvoice }]
                                  : []),
                          ],
                      })
                    : null;
            const charge = body.data?.object;
            const cartId = refundedInvoice?.cartId;
            if (cartId && "stripe" in paymentMethod) {
                // Several items share this card payment.
                const together = await InvoiceModel.find({ domain: domain._id, cartId, status: "paid" });
                await recordCartRefund(domain, together.map((i) => i.invoiceId), charge as Stripe.Charge, paymentMethod.stripe);
            } else if (
                refundedInvoice &&
                Number(charge?.amount_refunded) >= Number(charge?.amount)
            ) {
                await processRefund(domain._id, refundedInvoice.invoiceId);
            } else if (refundedInvoice) {
                // A part refund: record whatever has not been recorded yet (one credit note per new amount).
                const refundedNow = Math.round(Number(charge?.amount_refunded)) / 100;
                const delta = roundMoney(refundedNow - (refundedInvoice.refundedTotal || 0));
                if (delta > 0.004) {
                    await processPartRefund(
                        domain._id,
                        refundedInvoice.invoiceId,
                        delta,
                        `charge:${charge?.id}:${charge?.amount_refunded}`,
                    );
                }
            }
            return Response.json({ message: "refund recorded" });
        }

        // A renewal payment failed: tell the buyer (update your card) and the owner. Stripe retries by itself.
        if (body?.type === "invoice.payment_failed") {
            const proto = req.headers.get("x-forwarded-proto") || "http";
            await notifyPaymentFailed(domain, body.data?.object as Stripe.Invoice, `${proto}://${req.headers.get("host")}`);
            return Response.json({ message: "payment failure noticed" });
        }

        if (!(await provider.verify(body))) {
            return Response.json({ message: "Payment not verified" });
        }

        const object = body?.data?.object;
        // A whole cart paid at once.
        if (body?.type === "checkout.session.completed" && object?.metadata?.cartId) {
            const done = await completeCartPayment(domain, object as Stripe.Checkout.Session);
            return Response.json({ message: done ? "success" : "Cart not found" });
        }
        // Extra postage for a parcel, paid by the link in the owner's email.
        if (body?.type === "checkout.session.completed" && object?.metadata?.parcelId) {
            const done = await completeExtraPostage(domain, object as Stripe.Checkout.Session);
            return Response.json({ message: done ? "success" : "Parcel not found" });
        }
        if (body?.type === "invoice.paid") {
            // The first invoice of a subscription is recorded from the checkout event; only renewals are recorded here.
            if (object?.billing_reason === "subscription_create") {
                return Response.json({ message: "first payment is recorded from the checkout" });
            }
            // Stripe repeats events: one invoice is recorded once.
            if (
                object?.id &&
                (await InvoiceModel.exists({
                    domain: domain._id,
                    paymentProcessorTransactionId: object.id,
                }))
            ) {
                return Response.json({ message: "already recorded" });
            }
        }

        let metadata = provider.getMetadata(body) || {};
        if (!metadata.membershipId && body?.type === "invoice.paid" && object?.subscription) {
            // A subscription made before its invoices carried our details: find the membership by its subscription id.
            const owner = await MembershipModel.findOne({
                domain: domain._id,
                subscriptionId: object.subscription,
            });
            if (owner) {
                metadata = {
                    membershipId: owner.membershipId,
                    invoiceId: "",
                    currencyISOCode: object.currency ?? domain.settings.currencyISOCode ?? "",
                };
            }
        }
        const { membershipId, invoiceId, currencyISOCode } = metadata;

        const membership = await getMembership(domain._id, membershipId);
        if (!membership) {
            return Response.json({ message: "Membership not found" });
        }

        const customerId = body?.data?.object?.customer;
        if (customerId && typeof customerId === "string" && !membership.stripeCustomerId) {
            membership.stripeCustomerId = customerId;
            await membership.save();
        }

        const paymentPlan = await getPaymentPlan(
            domain._id,
            membership.paymentPlanId!,
        );
        const subscriptionId = await handleSubscription(
            paymentPlan,
            provider,
            body,
            membership,
        );

        await handleInvoice(
            domain,
            invoiceId,
            membership,
            paymentPlan,
            provider,
            currencyISOCode,
            body,
        );

        if (
            paymentPlan?.type === Constants.PaymentPlanType.EMI &&
            subscriptionId
        ) {
            await handleEMICancellation(
                domain._id,
                membership,
                paymentPlan,
                subscriptionId,
                provider,
            );
        }

        await activateMembership(domain, membership, paymentPlan);

        // The buyer gets a tax invoice (or receipt) by email; the payment stands even if that fails.
        const paidInvoice = await InvoiceModel.findOne({
            domain: domain._id,
            paymentProcessorTransactionId:
                provider.getPaymentIdentifier(body),
        });
        if (paidInvoice) {
            const pi = body?.data?.object?.payment_intent;
            const stripeInvoiceId =
                body?.type === "invoice.paid"
                    ? body?.data?.object?.id
                    : body?.data?.object?.invoice;
            const ids: Record<string, string> = {};
            if (pi) ids.paymentIntentId = pi;
            if (stripeInvoiceId) ids.stripeInvoiceId = stripeInvoiceId;
            if (Object.keys(ids).length) {
                await InvoiceModel.updateOne(
                    { _id: paidInvoice._id },
                    { $set: ids },
                );
            }
            // A physical item: record the order and the postage before the tax invoice is made.
            if (body?.type === "checkout.session.completed") {
                await recordPhysicalOrder(domain._id, paidInvoice.invoiceId, body.data?.object as Stripe.Checkout.Session);
            }
            await issueTaxInvoice(domain._id, paidInvoice.invoiceId);
        }

        return Response.json({ message: "success" });
    } catch (e) {
        error(`Error in payment webhook: ${e.message}`, {
            domain: req.headers.get("domain"),
            stack: e.stack,
        });
        return Response.json(
            { message: "The payment notice could not be processed" },
            { status: 400 },
        );
    }
}

async function getDomain(domainName: string | null) {
    return DomainModel.findOne({ name: domainName });
}

async function getMembership(
    domainId: mongoose.Types.ObjectId,
    membershipId: string,
) {
    return MembershipModel.findOne({
        domain: domainId,
        membershipId,
    });
}

async function getPaymentPlan(
    domainId: mongoose.Types.ObjectId,
    paymentPlanId: string,
) {
    return PaymentPlanModel.findOne({
        domain: domainId,
        planId: paymentPlanId,
        internal: false,
    });
}

async function handleSubscription(
    paymentPlan: PaymentPlan | null,
    paymentMethod: Payment,
    body: PaymentNotice | null,
    membership: InternalMembership,
) {
    let subscriptionId: string | undefined;
    if (
        paymentPlan?.type === Constants.PaymentPlanType.SUBSCRIPTION ||
        paymentPlan?.type === Constants.PaymentPlanType.EMI
    ) {
        subscriptionId = paymentMethod.getSubscriptionId(body);
        if (!membership.subscriptionId) {
            membership.subscriptionId = subscriptionId;
            membership.subscriptionMethod = paymentMethod.getName();
            await membership.save();
        }
    }
    return subscriptionId;
}

async function handleInvoice(
    domain: Domain,
    invoiceId: string,
    membership: InternalMembership,
    paymentPlan: PaymentPlan | null,
    paymentMethod: Payment,
    currencyISOCode: string,
    body: PaymentNotice | null,
) {
    const invoice = await InvoiceModel.findOne({
        domain: domain._id,
        invoiceId,
        status: Constants.InvoiceStatus.PENDING,
    });
    if (invoice) {
        invoice.paymentProcessorTransactionId =
            paymentMethod.getPaymentIdentifier(body);
        invoice.status = Constants.InvoiceStatus.PAID;
        await invoice.save();
    } else {
        // What Stripe actually took (a plan change takes only the difference; a discount makes a renewal smaller).
        const taken = body?.type === "invoice.paid" ? Math.max(0, Number(body?.data?.object?.amount_paid) || 0) / 100 : 0;
        await InvoiceModel.create({
            domain: domain._id,
            membershipId: membership.membershipId,
            membershipSessionId: membership.sessionId,
            ...(body?.data?.object?.billing_reason === "subscription_update" ? { planChange: true } : {}),
            amount:
                taken ||
                paymentPlan?.oneTimeAmount ||
                paymentPlan?.subscriptionYearlyAmount ||
                paymentPlan?.subscriptionMonthlyAmount ||
                paymentPlan?.emiAmount ||
                0,
            status: Constants.InvoiceStatus.PAID,
            paymentProcessor: paymentMethod.name,
            paymentProcessorTransactionId:
                paymentMethod.getPaymentIdentifier(body),
            currencyISOCode,
        });
    }
}

async function handleEMICancellation(
    domainId: mongoose.Types.ObjectId,
    membership: InternalMembership,
    paymentPlan: PaymentPlan,
    subscriptionId: string,
    paymentMethod: Payment,
) {
    const paidInvoicesCount = await InvoiceModel.countDocuments({
        domain: domainId,
        membershipId: membership.membershipId,
        status: Constants.InvoiceStatus.PAID,
        membershipSessionId: membership.sessionId,
    });
    if (paidInvoicesCount >= paymentPlan.emiTotalInstallments!) {
        await paymentMethod.cancel(subscriptionId);
    }
}

export async function GET(req: NextRequest) {
    return Response.json({ message: "success" });
}
