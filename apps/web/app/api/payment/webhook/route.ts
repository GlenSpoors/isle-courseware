import { roundMoney } from "@courselit/utils";
import { NextRequest } from "next/server";
import DomainModel, { Domain } from "@models/Domain";
import MembershipModel from "@models/Membership";
import { getPaymentMethod } from "@/payments-new";
import {
    Constants,
    Invoice,
    Membership,
    PaymentPlan,
} from "@courselit/common-models";
import PaymentPlanModel from "@models/PaymentPlan";
import InvoiceModel from "@models/Invoice";
import { error } from "@/services/logger";
import mongoose from "mongoose";
import Payment from "@/payments-new/payment";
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
        let body = JSON.parse(rawBody);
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
        const signed = paymentMethod as unknown as Payment;
        if (signed.verifyWebhook) {
            try {
                body = await signed.verifyWebhook(rawBody, req.headers);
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
                const ended: any = await MembershipModel.findOne({ domain: domain._id, subscriptionId });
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
                    ? await InvoiceModel.findOne<Invoice>({
                          domain: domain._id,
                          $or: [
                              ...(pi ? [{ paymentIntentId: pi }] : []),
                              ...(chargeInvoice
                                  ? [{ stripeInvoiceId: chargeInvoice }]
                                  : []),
                          ],
                      })
                    : null;
            const cartId = (refundedInvoice as any)?.cartId;
            if (cartId) {
                // Several items share this card payment.
                const together: any[] = await (InvoiceModel as any).find({ domain: domain._id, cartId, status: "paid" });
                await recordCartRefund(domain, together.map((i) => i.invoiceId), body.data.object, (paymentMethod as any).stripe);
            } else if (
                refundedInvoice &&
                body.data.object.amount_refunded >= body.data.object.amount
            ) {
                await processRefund(domain._id, refundedInvoice.invoiceId);
            } else if (refundedInvoice) {
                // A part refund: record whatever has not been recorded yet (one credit note per new amount).
                const refundedNow = Math.round(body.data.object.amount_refunded) / 100;
                const delta = roundMoney(refundedNow - ((refundedInvoice as any).refundedTotal || 0));
                if (delta > 0.004) {
                    await processPartRefund(
                        domain._id,
                        refundedInvoice.invoiceId,
                        delta,
                        `charge:${body.data.object.id}:${body.data.object.amount_refunded}`,
                    );
                }
            }
            return Response.json({ message: "refund recorded" });
        }

        // A renewal payment failed: tell the buyer (update your card) and the owner. Stripe retries by itself.
        if (body?.type === "invoice.payment_failed") {
            const proto = req.headers.get("x-forwarded-proto") || "http";
            await notifyPaymentFailed(domain, body.data.object, `${proto}://${req.headers.get("host")}`);
            return Response.json({ message: "payment failure noticed" });
        }

        if (!(await paymentMethod.verify(body))) {
            return Response.json({ message: "Payment not verified" });
        }

        const object = body?.data?.object;
        // A whole cart paid at once.
        if (body?.type === "checkout.session.completed" && object?.metadata?.cartId) {
            const done = await completeCartPayment(domain, object);
            return Response.json({ message: done ? "success" : "Cart not found" });
        }
        // Extra postage for a parcel, paid by the link in the owner's email.
        if (body?.type === "checkout.session.completed" && object?.metadata?.parcelId) {
            const done = await completeExtraPostage(domain, object);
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

        let metadata = paymentMethod.getMetadata(body) || {};
        if (!metadata.membershipId && body?.type === "invoice.paid" && object?.subscription) {
            // A subscription made before its invoices carried our details: find the membership by its subscription id.
            const owner = await MembershipModel.findOne<Membership>({
                domain: domain._id,
                subscriptionId: object.subscription,
            });
            if (owner) {
                metadata = {
                    membershipId: owner.membershipId,
                    invoiceId: "",
                    currencyISOCode: object.currency ?? domain.settings.currencyISOCode,
                };
            }
        }
        const { membershipId, invoiceId, currencyISOCode } = metadata;

        const membership = await getMembership(domain._id, membershipId);
        if (!membership) {
            return Response.json({ message: "Membership not found" });
        }

        const customerId = body?.data?.object?.customer;
        if (customerId && typeof customerId === "string" && !(membership as any).stripeCustomerId) {
            (membership as any).stripeCustomerId = customerId;
            await (membership as any).save();
        }

        const paymentPlan = await getPaymentPlan(
            domain._id,
            membership.paymentPlanId!,
        );
        const subscriptionId = await handleSubscription(
            paymentPlan,
            paymentMethod,
            body,
            membership,
        );

        await handleInvoice(
            domain,
            invoiceId,
            membership,
            paymentPlan,
            paymentMethod,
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
                paymentMethod,
            );
        }

        await activateMembership(domain, membership, paymentPlan);

        // The buyer gets a tax invoice (or receipt) by email; the payment stands even if that fails.
        const paidInvoice = await InvoiceModel.findOne<Invoice>({
            domain: domain._id,
            paymentProcessorTransactionId:
                paymentMethod.getPaymentIdentifier(body),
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
                    { _id: (paidInvoice as any)._id },
                    { $set: ids },
                );
            }
            // A physical item: record the order and the postage before the tax invoice is made.
            if (body?.type === "checkout.session.completed") {
                await recordPhysicalOrder(domain._id, paidInvoice.invoiceId, body.data.object);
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
    return DomainModel.findOne<Domain>({ name: domainName });
}

async function getMembership(
    domainId: mongoose.Types.ObjectId,
    membershipId: string,
) {
    return MembershipModel.findOne<Membership>({
        domain: domainId,
        membershipId,
    });
}

async function getPaymentPlan(
    domainId: mongoose.Types.ObjectId,
    paymentPlanId: string,
) {
    return PaymentPlanModel.findOne<PaymentPlan>({
        domain: domainId,
        planId: paymentPlanId,
        internal: false,
    });
}

async function handleSubscription(
    paymentPlan: PaymentPlan | null,
    paymentMethod: Payment,
    body: any,
    membership: Membership,
) {
    let subscriptionId: string | null = null;
    if (
        paymentPlan?.type === Constants.PaymentPlanType.SUBSCRIPTION ||
        paymentPlan?.type === Constants.PaymentPlanType.EMI
    ) {
        subscriptionId = paymentMethod.getSubscriptionId(body);
        if (!membership.subscriptionId) {
            membership.subscriptionId = subscriptionId;
            membership.subscriptionMethod = paymentMethod.getName();
            await (membership as any).save();
        }
    }
    return subscriptionId;
}

async function handleInvoice(
    domain: Domain,
    invoiceId: string,
    membership: Membership,
    paymentPlan: PaymentPlan | null,
    paymentMethod: any,
    currencyISOCode: string,
    body: any,
) {
    const invoice = await InvoiceModel.findOne<Invoice>({
        domain: domain._id,
        invoiceId,
        status: Constants.InvoiceStatus.PENDING,
    });
    if (invoice) {
        invoice.paymentProcessorTransactionId =
            paymentMethod.getPaymentIdentifier(body);
        invoice.status = Constants.InvoiceStatus.PAID;
        await (invoice as any).save();
    } else {
        // What Stripe actually took (a plan change takes only the difference; a discount makes a renewal smaller).
        const taken = body?.type === "invoice.paid" && Number(body?.data?.object?.amount_paid) > 0 ? Number(body.data.object.amount_paid) / 100 : 0;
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
    membership: Membership,
    paymentPlan: PaymentPlan,
    subscriptionId: string,
    paymentMethod: any,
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
