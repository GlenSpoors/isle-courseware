import { countryOf, deliveryCountries } from "@courselit/utils";
import Payment, { CartProps, InitiateProps, PaymentNotice } from "./payment";
import { responses } from "../config/strings";
import Stripe from "stripe";
import {
    Constants,
    PaymentPlan,
    SiteInfo,
    UIConstants,
} from "@courselit/common-models";
import { getUnitAmount } from "./helpers";
import { stripeId } from "./stripe-id";
import { openStripeSecret } from "@courselit/common-logic";

const {
    payment_invalid_settings: paymentInvalidSettings,
    currency_iso_not_set: currencyISONotSet,
} = responses;

/**
 * Accounts set to Stripe's 2025 or later message format name the subscription under `parent`. It is copied to where the
 * older format has it, so a renewal finds its membership whichever format the account sends.
 */
function fillSubscription(invoice: Stripe.Invoice) {
    const { parent } = invoice as {
        parent?: {
            subscription_details?: {
                subscription?: string | Stripe.Subscription | null;
                metadata?: Stripe.Metadata | null;
            } | null;
        } | null;
    };
    const details = parent?.subscription_details;
    if (!details) return;
    invoice.subscription ??= details.subscription ?? null;
    invoice.subscription_details ??= { metadata: details.metadata ?? null };
}

export default class StripePayment implements Payment {
    public siteinfo: SiteInfo;
    public name: string;
    public stripe!: Stripe;

    constructor(siteinfo: SiteInfo) {
        this.siteinfo = siteinfo;
        this.name = UIConstants.PAYMENT_METHOD_STRIPE;
    }

    async setup() {
        if (!this.siteinfo.currencyISOCode) {
            throw new Error(currencyISONotSet);
        }

        if (!this.siteinfo.stripeKey || !this.siteinfo.stripeSecret) {
            throw new Error(`${this.name} ${paymentInvalidSettings}`);
        }

        this.stripe = new Stripe(openStripeSecret("stripeSecret", this.siteinfo.stripeSecret)!, {
            typescript: true,
        });

        return this;
    }

    /** The currency set in the site's settings (setup refuses to start without one). */
    private currency(): string {
        const currency = this.siteinfo.currencyISOCode;
        if (!currency) throw new Error(currencyISONotSet);
        return currency;
    }

    async initiate({ metadata: details, paymentPlan, product, origin, physical, lines }: InitiateProps) {
        const unit_amount = Math.round(getUnitAmount(paymentPlan) * 100);
        const metadata: Stripe.MetadataParam = { ...details };
        const sessionPayload: Stripe.Checkout.SessionCreateParams = {
            payment_method_types: ["card"],
            line_items: [
                {
                    price_data: {
                        currency: this.currency(),
                        product_data: {
                            name: product.title,
                        },
                        unit_amount,
                        recurring: this.getRecurring(paymentPlan),
                    },
                    quantity: 1,
                },
            ],
            mode:
                paymentPlan.type === Constants.PaymentPlanType.SUBSCRIPTION ||
                paymentPlan.type === Constants.PaymentPlanType.EMI
                    ? "subscription"
                    : "payment",
            success_url: `${origin}/checkout/verify?id=${details.invoiceId}`,
            cancel_url: `${origin}/checkout?type=${product.type}&id=${product.id}`,
            metadata,
            allow_promotion_codes: true,
        };
        // A physical item bought in several sizes or quantities: one line each, at the price worked out on the server.
        if (lines?.length && sessionPayload.mode === "payment") {
            sessionPayload.line_items = lines.map((line) => ({
                price_data: {
                    currency: this.currency(),
                    product_data: { name: line.detail ? `${product.title} (${line.detail})` : product.title },
                    unit_amount: Math.round(line.unitPrice * 100),
                },
                quantity: line.quantity,
            }));
        }
        if (sessionPayload.mode === "subscription") {
            // Stripe copies this onto every invoice of the subscription (subscription_details.metadata), so renewals can be
            // matched to the membership. Without it a renewal arrives with no way to tell whose it is.
            sessionPayload.subscription_data = { metadata };
        }
        if (physical && sessionPayload.mode === "payment") {
            const currency = this.currency();
            const home = countryOf(this.siteinfo);
            const rate = (
            label: string,
            dollars: number,
        ): Stripe.Checkout.SessionCreateParams.ShippingOption => ({
                shipping_rate_data: {
                    type: "fixed_amount",
                    fixed_amount: { amount: Math.round(dollars * 100), currency },
                    display_name: label,
                },
            });
            sessionPayload.shipping_address_collection = {
                allowed_countries: deliveryCountries(
                    home.code,
                    physical.shipWorld !== null,
                ) as Stripe.Checkout.SessionCreateParams.ShippingAddressCollection.AllowedCountry[],
            };
            sessionPayload.shipping_options = [
                rate(physical.shipWorld === null ? `Postage (${home.name})` : `Postage within ${home.name}`, physical.shipAu),
                ...(physical.shipWorld === null ? [] : [rate("Postage overseas", physical.shipWorld)]),
            ];
            sessionPayload.metadata = { ...metadata, physical: "1" };
        }
        const session =
            await this.stripe.checkout.sessions.create(sessionPayload);

        return session.id;
    }

    /** One checkout for everything in a cart: a line for each thing and one postage charge. */
    async initiateCart({ cartId, currencyISOCode, origin, lines, postage }: CartProps) {
        const currency = this.currency();
        const home = countryOf(this.siteinfo);
        const rate = (
            label: string,
            dollars: number,
        ): Stripe.Checkout.SessionCreateParams.ShippingOption => ({
            shipping_rate_data: {
                type: "fixed_amount",
                fixed_amount: { amount: Math.round(dollars * 100), currency },
                display_name: label,
            },
        });
        const payload: Stripe.Checkout.SessionCreateParams = {
            payment_method_types: ["card"],
            line_items: lines.map((line) => ({
                price_data: {
                    currency,
                    product_data: { name: line.name.slice(0, 250) },
                    unit_amount: Math.round(line.unitPrice * 100),
                },
                quantity: line.quantity,
            })),
            mode: "payment",
            success_url: `${origin}/checkout/verify?id=${cartId}&cart=1`,
            cancel_url: `${origin}/cart`,
            metadata: { cartId, currencyISOCode },
            allow_promotion_codes: true,
        };
        if (postage) {
            payload.shipping_address_collection = {
                allowed_countries: deliveryCountries(
                    home.code,
                    postage.world !== null,
                ) as Stripe.Checkout.SessionCreateParams.ShippingAddressCollection.AllowedCountry[],
            };
            payload.shipping_options = [
                rate(postage.world === null ? `Postage (${home.name})` : `Postage within ${home.name}`, postage.au),
                ...(postage.world === null ? [] : [rate("Postage overseas", postage.world)]),
            ];
        }
        const session = await this.stripe.checkout.sessions.create(payload);
        return session.id;
    }

    async getCurrencyISOCode() {
        return this.siteinfo.currencyISOCode!;
    }

    /**
     * Stripe signs every webhook. Without this check anyone could post a fake "payment completed" message and be given a
     * product for nothing, so a missing webhook secret or a wrong signature is refused.
     */
    async verifyWebhook(
        rawBody: string,
        headers: Headers,
    ): Promise<PaymentNotice> {
        const secret = openStripeSecret("stripeWebhookSecret", this.siteinfo.stripeWebhookSecret);
        const signature = headers.get("stripe-signature");
        if (!secret) {
            throw new Error("The Stripe webhook secret is not set");
        }
        if (!signature) {
            throw new Error("Missing Stripe signature");
        }
        const event = this.stripe.webhooks.constructEvent(
            rawBody,
            signature,
            secret,
        );
        if (event.type.startsWith("invoice.")) {
            fillSubscription(event.data.object as Stripe.Invoice);
        }
        return event as PaymentNotice;
    }

    async verify(event: Stripe.Event) {
        if (!event) {
            return false;
        }
        if (
            event.type === "checkout.session.completed" &&
            event.data.object.payment_status === "paid"
        ) {
            return true;
        }
        if (
            event.type === "invoice.paid" &&
            event.data.object.billing_reason === "subscription_cycle"
        ) {
            return true;
        }
        // The charge for moving between plans (nothing to record when it came to nothing or a credit).
        if (
            event.type === "invoice.paid" &&
            event.data.object.billing_reason === "subscription_update" &&
            event.data.object.amount_paid > 0
        ) {
            return true;
        }
        return false;
    }

    getPaymentIdentifier(event: Stripe.Event) {
        return (event.data.object as { id: string }).id;
    }

    getMetadata(event: Stripe.Event) {
        if (event.type === "checkout.session.completed") {
            return event.data.object.metadata ?? {};
        }
        return (
            (event.data.object as Partial<Stripe.Invoice>).subscription_details
                ?.metadata ?? {}
        );
    }

    getName() {
        return this.name;
    }

    async cancel(subscriptionId: string) {
        try {
            let subscription =
                await this.stripe.subscriptions.retrieve(subscriptionId);
            if (subscription && subscription.status !== "canceled") {
                subscription =
                    await this.stripe.subscriptions.cancel(subscriptionId);
            }
            return subscription;
        } catch (error) {
            throw new Error(`Failed to cancel subscription: ${error.message}`);
        }
    }

    /**
     * Gives a running subscription a new price (another plan). With chargeNow, Stripe bills or credits the difference for the
     * rest of the period at once, and refuses the change if the card is declined; without it the new price applies from the
     * next payment (Stripe starts a new period at once when monthly becomes yearly or the reverse).
     */
    async changeSubscription(subscriptionId: string, { amount, interval, chargeNow, productId, productName }: { amount: number; interval: "month" | "year"; chargeNow: boolean; productId: string; productName: string }) {
        const subscription = await this.stripe.subscriptions.retrieve(subscriptionId);
        if (!["active", "trialing"].includes(subscription.status)) throw new Error("Stripe says this subscription is not running (a payment may have failed).");
        const item = subscription.items.data[0];
        // The product Stripe made for the checkout is switched off afterwards, so each plan gets its own lasting one.
        try {
            const found = await this.stripe.products.retrieve(productId);
            if (!found.active) await this.stripe.products.update(productId, { active: true });
        } catch (e: any) {
            if (e?.code !== "resource_missing") throw e;
            await this.stripe.products.create({ id: productId, name: productName.slice(0, 250) });
        }
        await this.stripe.subscriptions.update(subscriptionId, {
            items: [
                {
                    id: item.id,
                    price_data: {
                        currency: item.price.currency,
                        product: productId,
                        recurring: { interval },
                        unit_amount: Math.round(amount * 100),
                    },
                },
            ],
            proration_behavior: chargeNow ? "always_invoice" : "none",
            payment_behavior: "error_if_incomplete",
        });
    }

    getSubscriptionId(event: Stripe.Event) {
        return stripeId(
            (event.data.object as Pick<Stripe.Invoice, "subscription">)
                .subscription,
        );
    }

    async validateSubscription(subscriptionId: string) {
        const subscription =
            await this.stripe.subscriptions.retrieve(subscriptionId);

        if (subscription.status === "active") {
            return true;
        } else {
            return false;
        }
    }

    private getRecurring(paymentPlan: PaymentPlan) {
        let recurring:
            | Stripe.Checkout.SessionCreateParams.LineItem.PriceData.Recurring
            | undefined = undefined;

        switch (paymentPlan.type) {
            case Constants.PaymentPlanType.SUBSCRIPTION:
                recurring = {
                    interval: paymentPlan.subscriptionYearlyAmount
                        ? "year"
                        : "month",
                };
                break;
            case Constants.PaymentPlanType.EMI:
                recurring = {
                    interval: "month",
                };
                break;
        }

        return recurring;
    }
}
