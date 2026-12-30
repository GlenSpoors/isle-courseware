"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useToast } from "@courselit/components-library";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import { TOAST_TITLE_ERROR, TOAST_TITLE_SUCCESS } from "@ui-config/strings";
import { Trash2 } from "lucide-react";

const PLAN_FIELDS = `
    planId name type oneTimeAmount emiAmount emiTotalInstallments
    subscriptionMonthlyAmount subscriptionYearlyAmount description
    entityId entityType brands productIds builtin
`;

const describe = (plan: any) => {
    const type = String(plan.type).toLowerCase();
    if (type === "free") return "Free";
    if (type === "onetime")
        return `${plan.oneTimeAmount} once`;
    if (type === "emi")
        return `${plan.emiAmount} × ${plan.emiTotalInstallments}`;
    if (plan.subscriptionMonthlyAmount)
        return `${plan.subscriptionMonthlyAmount} a month`;
    if (plan.subscriptionYearlyAmount)
        return `${plan.subscriptionYearlyAmount} a year`;
    return type;
};

/**
 * Pricing plans saved for the whole site: save one of this product's plans once,
 * then add it to any other product without typing it in again. Adding makes a
 * normal plan on the product (a copy).
 */
export default function SavedPlans({
    productId,
    brand,
    paymentPlans,
    setPaymentPlans,
    defaultPaymentPlan,
    setDefaultPaymentPlan,
    entityType = "COURSE",
}: {
    /** The product's or community's id. */
    productId: string;
    entityType?: "COURSE" | "COMMUNITY";
    brand?: string;
    paymentPlans: any[];
    setPaymentPlans: (plans: any[]) => void;
    defaultPaymentPlan: string;
    setDefaultPaymentPlan: (planId: string) => void;
}) {
    const { toast } = useToast();
    const fetch = useGraphQLFetch();
    const [templates, setTemplates] = useState<any[]>([]);
    const [busy, setBusy] = useState(false);
    const [showAll, setShowAll] = useState(false);
    const [loadError, setLoadError] = useState("");
    const [loaded, setLoaded] = useState(false);

    const run = useCallback(
        async (query: string, variables: Record<string, unknown> = {}) =>
            fetch.setPayload({ query, variables }).build().exec(),
        [fetch],
    );

    const load = useCallback(async () => {
        try {
            const response = await run(
                `query { templates: getPlanTemplates { ${PLAN_FIELDS} } }`,
            );
            setTemplates(response?.templates ?? []);
            setLoadError("");
        } catch (err: any) {
            setTemplates([]);
            setLoadError(err?.message || "could not be loaded");
        } finally {
            setLoaded(true);
        }
    }, [run]);

    useEffect(() => {
        void load();
    }, [load]);

    const act = async (action: () => Promise<void>) => {
        setBusy(true);
        try {
            await action();
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        } finally {
            setBusy(false);
        }
    };

    const save = (plan: any) =>
        act(async () => {
            await run(
                `mutation ($planId: String!) { t: saveAsPlanTemplate(planId: $planId) { planId } }`,
                { planId: plan.planId },
            );
            await load();
            toast({
                title: TOAST_TITLE_SUCCESS,
                description: `"${plan.name}" saved for all products.`,
            });
        });

    const apply = (template: any) =>
        act(async () => {
            const response = await run(
                `mutation ($templateId: String!, $entityId: String!, $entityType: MembershipEntityType!) {
                    plan: applyPlanTemplate(templateId: $templateId, entityId: $entityId, entityType: $entityType) { ${PLAN_FIELDS} }
                }`,
                {
                    templateId: template.planId,
                    entityId: productId,
                    entityType,
                },
            );
            if (response?.plan) {
                setPaymentPlans([...paymentPlans, response.plan]);
                if (!defaultPaymentPlan) {
                    setDefaultPaymentPlan(response.plan.planId);
                }
            }
        });

    const remove = (template: any) =>
        act(async () => {
            await run(
                `mutation ($templateId: String!) { t: archivePlanTemplate(templateId: $templateId) { planId } }`,
                { templateId: template.planId },
            );
            await load();
        });

    // A saved plan is offered if it has no limits, or it names this product or its brand.
    const fits = (template: any) =>
        showAll ||
        !(template.brands?.length || template.productIds?.length) ||
        (template.productIds ?? []).includes(productId) ||
        (brand ? (template.brands ?? []).includes(brand) : false);
    const offered = templates.filter(fits);

    const savable = paymentPlans.filter(
        (plan) =>
            !templates.some(
                (template) =>
                    template.name === plan.name &&
                    String(template.type).toLowerCase() ===
                        String(plan.type).toLowerCase() &&
                    describe(template) === describe(plan),
            ),
    );


    // Not offered again if the product already has a plan of that kind (a product
    // may have one of each kind, except subscriptions which differ by price).
    const alreadyHas = (template: any) =>
        paymentPlans.some(
            (plan) =>
                String(plan.type).toLowerCase() ===
                    String(template.type).toLowerCase() &&
                (String(plan.type).toLowerCase() !== "subscription" ||
                    describe(plan) === describe(template)),
        );
    const toAdd = offered.filter((template) => !alreadyHas(template));

    return (
        <div className="mt-4 space-y-2" data-testid="saved-plans">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Use a saved plan
            </p>
            {toAdd.length > 0 ? (
                <ul className="space-y-2">
                    {toAdd.map((template) => (
                        <li
                            key={template.planId}
                            className="flex items-center justify-between gap-2 rounded-md border bg-background p-2"
                        >
                            <span className="text-sm font-medium">
                                {template.name}
                                <span className="ml-2 text-xs font-normal text-muted-foreground">
                                    {describe(template)}
                                </span>
                            </span>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => void apply(template)}
                            >
                                Add
                            </Button>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="text-xs text-muted-foreground">
                    {!loaded
                        ? "Loading the site's saved plans…"
                        : loadError
                          ? `The saved plans could not be loaded: ${loadError}`
                          : templates.length === 0
                            ? "There are no saved plans yet."
                            : "Every saved plan that fits is already on this product."}
                </p>
            )}
            <p className="text-xs text-muted-foreground">
                {templates.length > offered.length && !showAll && (
                    <button
                        type="button"
                        className="mr-2 underline"
                        onClick={() => setShowAll(true)}
                    >
                        Show all {templates.length} saved plans
                    </button>
                )}
                <a className="underline" href="/dashboard/pricing-plans">
                    Manage the site&apos;s pricing plans
                </a>
            </p>
            {savable.length > 0 && (
                <div className="flex flex-wrap gap-2">
                    {savable.map((plan) => (
                        <Button
                            key={plan.planId}
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-auto px-1 text-xs underline"
                            disabled={busy}
                            onClick={() => void save(plan)}
                        >
                            Save &quot;{plan.name}&quot; for all products
                        </Button>
                    ))}
                </div>
            )}
        </div>
    );
}
