import { createHmac, timingSafeEqual } from "node:crypto";
import { PaymentPlan, Constants } from "@courselit/common-models";
const { PaymentPlanType: paymentPlanType } = Constants;

export function getUnitAmount(plan: PaymentPlan): number {
    switch (plan.type) {
        case paymentPlanType.ONE_TIME:
            return plan.oneTimeAmount!;
        case paymentPlanType.EMI:
            return plan.emiAmount!;
        case paymentPlanType.SUBSCRIPTION:
            return (
                plan.subscriptionMonthlyAmount || plan.subscriptionYearlyAmount!
            );
        case paymentPlanType.FREE:
            return 0;
        default:
            throw new Error(`Invalid plan type: ${plan.type}`);
    }
}

/** Checks a webhook signed with HMAC-SHA256 over its exact words (Razorpay, LemonSqueezy). Throws unless it is the provider's. */
export function checkedWebhook(rawBody: string, signature: string | null, secret: string | undefined) {
    if (!secret) throw new Error("The webhook secret is not set");
    if (!signature) throw new Error("Missing signature");
    const wanted = new TextEncoder().encode(createHmac("sha256", secret).update(rawBody).digest("hex"));
    const given = new TextEncoder().encode(signature);
    if (wanted.length !== given.length || !timingSafeEqual(wanted, given)) throw new Error("Wrong signature");
    return JSON.parse(rawBody);
}
