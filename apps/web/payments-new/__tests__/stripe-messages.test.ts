/** @jest-environment node */
import Stripe from "stripe";
import type { SiteInfo } from "@courselit/common-models";
import StripePayment from "../stripe-payment";

// The keys here are plain: opening sealed ones is tested where it is done.
jest.mock("@courselit/common-logic", () => ({
    openStripeSecret: (_field: string, value: string) => value,
}));

const secret = "whsec_test";
const site = {
    currencyISOCode: "aud",
    stripeKey: "pk_test_x",
    stripeSecret: "sk_test_x",
    stripeWebhookSecret: secret,
} as unknown as SiteInfo;

const metadata = { membershipId: "m1", invoiceId: "i1" };

/** Sends a renewal through the same signature check as a real one. */
async function received(invoice: object) {
    const payment = await new StripePayment(site).setup();
    const body = JSON.stringify({
        id: "evt_1",
        object: "event",
        type: "invoice.paid",
        data: { object: { id: "in_1", billing_reason: "subscription_cycle", ...invoice } },
    });
    const signature = new Stripe("sk_test_x").webhooks.generateTestHeaderString({ payload: body, secret });
    const event = (await payment.verifyWebhook(
        body,
        new Headers({ "stripe-signature": signature }),
    )) as Stripe.Event;
    return { payment, event };
}

describe("Stripe's messages about renewals", () => {
    it.each([
        ["older format", { subscription: "sub_1", subscription_details: { metadata } }],
        ["newer format", { parent: { subscription_details: { subscription: "sub_1", metadata } } }],
    ])("finds the subscription and the membership (%s)", async (_name, invoice) => {
        const { payment, event } = await received(invoice);
        expect(await payment.verify(event)).toBe(true);
        expect(payment.getPaymentIdentifier(event)).toBe("in_1");
        expect(payment.getSubscriptionId(event)).toBe("sub_1");
        expect(payment.getMetadata(event)).toEqual(metadata);
    });

    it("refuses a message with a wrong signature", async () => {
        const payment = await new StripePayment(site).setup();
        await expect(
            payment.verifyWebhook("{}", new Headers({ "stripe-signature": "t=1,v1=00" })),
        ).rejects.toThrow();
    });
});
