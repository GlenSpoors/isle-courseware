import { getPlanPrice } from "@courselit/utils";

/** Whether the plan a product is offered on costs nothing (a product with no plan at all is not called free). */
export function isFreeProduct(product: {
    paymentPlans?: any[];
    defaultPaymentPlan?: string;
}): boolean {
    const plan = product.paymentPlans?.find((p) => p.planId === product.defaultPaymentPlan) ?? product.paymentPlans?.[0];
    return !!plan && getPlanPrice(plan).amount === 0;
}
