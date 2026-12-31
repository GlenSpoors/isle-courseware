import type { PaymentPlan } from "@courselit/common-models";
import { formatMoney } from "./money";

type PlanAmounts = Pick<
    PaymentPlan,
    | "oneTimeAmount"
    | "emiAmount"
    | "emiTotalInstallments"
    | "subscriptionMonthlyAmount"
    | "subscriptionYearlyAmount"
> & { type: string };

/** What a plan costs, in words, for the owner's pages and emails: "Free", "A$20.00 once", "A$5.00 a month". */
export function planPriceText(plan: PlanAmounts, currency: string) {
    const money = (amount?: number) => formatMoney(amount || 0, currency);
    switch (plan.type.toLowerCase()) {
        case "free":
            return "Free";
        case "onetime":
            return `${money(plan.oneTimeAmount)} once`;
        case "emi":
            return `${money(plan.emiAmount)} × ${plan.emiTotalInstallments}`;
        default:
            return plan.subscriptionYearlyAmount
                ? `${money(plan.subscriptionYearlyAmount)} a year`
                : `${money(plan.subscriptionMonthlyAmount)} a month`;
    }
}
