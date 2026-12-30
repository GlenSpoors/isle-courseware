"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import DashboardContent from "@components/admin/dashboard-content";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@courselit/components-library";
import { UIConstants } from "@courselit/common-models";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import { useProducts } from "@/hooks/use-products";
import { TOAST_TITLE_ERROR } from "@ui-config/strings";

const { permissions } = UIConstants;

const PLAN_FIELDS = `
    planId name type oneTimeAmount emiAmount emiTotalInstallments
    subscriptionMonthlyAmount subscriptionYearlyAmount description
    brands productIds builtin
`;

const TYPES = [
    { value: "free", label: "Free" },
    { value: "onetime", label: "One payment" },
    { value: "emi", label: "Instalments" },
    { value: "subscription", label: "Subscription" },
] as const;

type Draft = {
    planId?: string;
    name: string;
    type: string;
    oneTimeAmount: string;
    emiAmount: string;
    emiTotalInstallments: string;
    subscriptionMonthlyAmount: string;
    subscriptionYearlyAmount: string;
    description: string;
    brands: string;
    productIds: string[];
};

const emptyDraft = (): Draft => ({
    name: "",
    type: "free",
    oneTimeAmount: "",
    emiAmount: "",
    emiTotalInstallments: "",
    subscriptionMonthlyAmount: "",
    subscriptionYearlyAmount: "",
    description: "",
    brands: "",
    productIds: [],
});

const fromPlan = (plan: any): Draft => ({
    planId: plan.planId,
    name: plan.name,
    type: String(plan.type).toLowerCase(),
    oneTimeAmount: plan.oneTimeAmount?.toString() ?? "",
    emiAmount: plan.emiAmount?.toString() ?? "",
    emiTotalInstallments: plan.emiTotalInstallments?.toString() ?? "",
    subscriptionMonthlyAmount: plan.subscriptionMonthlyAmount?.toString() ?? "",
    subscriptionYearlyAmount: plan.subscriptionYearlyAmount?.toString() ?? "",
    description: plan.description ?? "",
    brands: (plan.brands ?? []).join(", "),
    productIds: plan.productIds ?? [],
});

const priceOf = (plan: any) => {
    const type = String(plan.type).toLowerCase();
    if (type === "free") return "Free";
    if (type === "onetime") return `${plan.oneTimeAmount} once`;
    if (type === "emi") return `${plan.emiAmount} × ${plan.emiTotalInstallments}`;
    if (plan.subscriptionMonthlyAmount)
        return `${plan.subscriptionMonthlyAmount} a month`;
    if (plan.subscriptionYearlyAmount)
        return `${plan.subscriptionYearlyAmount} a year`;
    return type;
};

const num = (value: string) => (value.trim() === "" ? undefined : Number(value));

/**
 * The site's pricing plans, kept in one place. Add any of them to a product from
 * its Manage page. A plan can be limited to some brands or products; one with
 * neither is offered everywhere. The Free plan is built in and always here.
 */
export default function PricingPlansPage() {
    const { toast } = useToast();
    const fetch = useGraphQLFetch();
    const [plans, setPlans] = useState<any[]>([]);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [busy, setBusy] = useState(false);
    const [brandFilter, setBrandFilter] = useState("");
    const [productFilter, setProductFilter] = useState("");
    const { products } = useProducts(1, 100, ["COURSE", "DOWNLOAD"]);

    const run = useCallback(
        async (query: string, variables: Record<string, unknown> = {}) =>
            fetch.setPayload({ query, variables }).build().exec(),
        [fetch],
    );

    const load = useCallback(async () => {
        try {
            const response = await run(
                `query { plans: getPlanTemplates { ${PLAN_FIELDS} } }`,
            );
            setPlans(response?.plans ?? []);
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        }
    }, [run, toast]);

    useEffect(() => {
        void load();
    }, [load]);

    const brandsInUse = useMemo(
        () =>
            Array.from(
                new Set([
                    ...plans.flatMap((plan) => plan.brands ?? []),
                    ...products
                        .map((product: any) => product.brand)
                        .filter(Boolean),
                ]),
            ).sort(),
        [plans, products],
    );

    const productName = (id: string) =>
        products.find((product: any) => product.courseId === id)?.title ?? id;

    const shown = plans.filter((plan) => {
        const unlimited = !(plan.brands?.length || plan.productIds?.length);
        if (brandFilter && !unlimited && !(plan.brands ?? []).includes(brandFilter))
            return false;
        if (productFilter && !unlimited && !(plan.productIds ?? []).includes(productFilter))
            return false;
        return true;
    });

    const save = async () => {
        if (!draft) return;
        setBusy(true);
        try {
            const variables: Record<string, unknown> = {
                name: draft.name,
                type: draft.type,
                oneTimeAmount: draft.type === "onetime" ? num(draft.oneTimeAmount) : undefined,
                emiAmount: draft.type === "emi" ? num(draft.emiAmount) : undefined,
                emiTotalInstallments:
                    draft.type === "emi" ? num(draft.emiTotalInstallments) : undefined,
                subscriptionMonthlyAmount:
                    draft.type === "subscription" ? num(draft.subscriptionMonthlyAmount) : undefined,
                subscriptionYearlyAmount:
                    draft.type === "subscription" ? num(draft.subscriptionYearlyAmount) : undefined,
                description: draft.description,
                brands: draft.brands
                    .split(",")
                    .map((value) => value.trim())
                    .filter(Boolean),
                productIds: draft.productIds,
            };
            const args = `$name: String!, $type: PaymentPlanType!, $oneTimeAmount: Float, $emiAmount: Float, $emiTotalInstallments: Int, $subscriptionMonthlyAmount: Float, $subscriptionYearlyAmount: Float, $description: String, $brands: [String], $productIds: [String]`;
            const pass = `name: $name, type: $type, oneTimeAmount: $oneTimeAmount, emiAmount: $emiAmount, emiTotalInstallments: $emiTotalInstallments, subscriptionMonthlyAmount: $subscriptionMonthlyAmount, subscriptionYearlyAmount: $subscriptionYearlyAmount, description: $description, brands: $brands, productIds: $productIds`;
            if (draft.planId) {
                await run(
                    `mutation ($templateId: String!, ${args}) { p: updatePlanTemplate(templateId: $templateId, ${pass}) { planId } }`,
                    { ...variables, templateId: draft.planId },
                );
            } else {
                await run(
                    `mutation (${args}) { p: createPlanTemplate(${pass}) { planId } }`,
                    variables,
                );
            }
            setDraft(null);
            await load();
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

    const remove = async (plan: any) => {
        setBusy(true);
        try {
            await run(
                `mutation ($templateId: String!) { p: archivePlanTemplate(templateId: $templateId) { planId } }`,
                { templateId: plan.planId },
            );
            await load();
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

    const set = (changes: Partial<Draft>) => setDraft({ ...draft!, ...changes });

    return (
        <DashboardContent
            breadcrumbs={[{ label: "Pricing plans", href: "#" }]}
            permissions={[permissions.manageAnyCourse, permissions.manageCourse]}
        >
            <div className="space-y-6" data-testid="pricing-plans">
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                        <h1 className="text-4xl font-semibold">Pricing plans</h1>
                        <p className="mt-2 text-muted-foreground">
                            Plans for the whole site. Add one to a product from
                            its Manage page.
                        </p>
                    </div>
                    <Button onClick={() => setDraft(emptyDraft())} disabled={busy}>
                        <Plus className="mr-2 h-4 w-4" />
                        New plan
                    </Button>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-muted-foreground">Show plans for</span>
                    <select
                        aria-label="Filter by brand"
                        className="h-8 rounded border border-black bg-white px-2"
                        value={brandFilter}
                        onChange={(event) => setBrandFilter(event.target.value)}
                    >
                        <option value="">any brand</option>
                        {brandsInUse.map((brand) => (
                            <option key={brand} value={brand}>
                                {brand}
                            </option>
                        ))}
                    </select>
                    <select
                        aria-label="Filter by product"
                        className="h-8 max-w-[16rem] rounded border border-black bg-white px-2"
                        value={productFilter}
                        onChange={(event) => setProductFilter(event.target.value)}
                    >
                        <option value="">any product</option>
                        {products.map((product: any) => (
                            <option key={product.courseId} value={product.courseId}>
                                {product.title}
                            </option>
                        ))}
                    </select>
                </div>

                <ul className="divide-y rounded-md border">
                    {shown.map((plan) => (
                        <li
                            key={plan.planId}
                            className="flex flex-wrap items-center justify-between gap-2 p-3"
                        >
                            <div>
                                <p className="font-medium">
                                    {plan.name}{" "}
                                    <span className="font-normal text-muted-foreground">
                                        {priceOf(plan)}
                                    </span>
                                    {plan.builtin && (
                                        <span className="ml-2 rounded border border-black px-1.5 text-xs">
                                            built in
                                        </span>
                                    )}
                                </p>
                                <p className="text-sm text-muted-foreground">
                                    {plan.brands?.length || plan.productIds?.length
                                        ? [
                                              plan.brands?.length
                                                  ? `Brands: ${plan.brands.join(", ")}`
                                                  : "",
                                              plan.productIds?.length
                                                  ? `Products: ${plan.productIds.map(productName).join(", ")}`
                                                  : "",
                                          ]
                                              .filter(Boolean)
                                              .join(" · ")
                                        : "Available on every product"}
                                </p>
                            </div>
                            {!plan.builtin && (
                                <div className="flex gap-1">
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        disabled={busy}
                                        onClick={() => setDraft(fromPlan(plan))}
                                    >
                                        <Pencil className="mr-1 h-4 w-4" />
                                        Edit
                                    </Button>
                                    <Button
                                        size="icon"
                                        variant="ghost"
                                        disabled={busy}
                                        aria-label={`Remove ${plan.name}`}
                                        onClick={() => void remove(plan)}
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </Button>
                                </div>
                            )}
                        </li>
                    ))}
                    {shown.length === 0 && (
                        <li className="p-3 text-sm text-muted-foreground">
                            No plans match.
                        </li>
                    )}
                </ul>

                {draft && (
                    <form
                        className="space-y-4 rounded-md border p-4"
                        onSubmit={(event) => {
                            event.preventDefault();
                            void save();
                        }}
                    >
                        <h2 className="text-xl font-semibold">
                            {draft.planId ? "Edit plan" : "New plan"}
                        </h2>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-1">
                                <Label htmlFor="plan-name">Name</Label>
                                <Input
                                    id="plan-name"
                                    required
                                    value={draft.name}
                                    onChange={(e) => set({ name: e.target.value })}
                                />
                            </div>
                            <div className="space-y-1">
                                <Label htmlFor="plan-type">Kind of plan</Label>
                                <select
                                    id="plan-type"
                                    className="h-9 w-full rounded border border-black bg-white px-2"
                                    value={draft.type}
                                    onChange={(e) => set({ type: e.target.value })}
                                >
                                    {TYPES.map((type) => (
                                        <option key={type.value} value={type.value}>
                                            {type.label}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            {draft.type === "onetime" && (
                                <div className="space-y-1">
                                    <Label htmlFor="plan-one">Price</Label>
                                    <Input id="plan-one" type="number" min={0} step="0.01" value={draft.oneTimeAmount} onChange={(e) => set({ oneTimeAmount: e.target.value })} />
                                </div>
                            )}
                            {draft.type === "emi" && (
                                <>
                                    <div className="space-y-1">
                                        <Label htmlFor="plan-emi">Each instalment</Label>
                                        <Input id="plan-emi" type="number" min={0} step="0.01" value={draft.emiAmount} onChange={(e) => set({ emiAmount: e.target.value })} />
                                    </div>
                                    <div className="space-y-1">
                                        <Label htmlFor="plan-emi-n">Number of instalments</Label>
                                        <Input id="plan-emi-n" type="number" min={2} value={draft.emiTotalInstallments} onChange={(e) => set({ emiTotalInstallments: e.target.value })} />
                                    </div>
                                </>
                            )}
                            {draft.type === "subscription" && (
                                <>
                                    <div className="space-y-1">
                                        <Label htmlFor="plan-month">Monthly price</Label>
                                        <Input id="plan-month" type="number" min={0} step="0.01" value={draft.subscriptionMonthlyAmount} onChange={(e) => set({ subscriptionMonthlyAmount: e.target.value, subscriptionYearlyAmount: "" })} />
                                    </div>
                                    <div className="space-y-1">
                                        <Label htmlFor="plan-year">or yearly price</Label>
                                        <Input id="plan-year" type="number" min={0} step="0.01" value={draft.subscriptionYearlyAmount} onChange={(e) => set({ subscriptionYearlyAmount: e.target.value, subscriptionMonthlyAmount: "" })} />
                                    </div>
                                </>
                            )}
                        </div>
                        <div className="space-y-1">
                            <Label htmlFor="plan-desc">Description (optional)</Label>
                            <Textarea id="plan-desc" rows={2} value={draft.description} onChange={(e) => set({ description: e.target.value })} />
                        </div>
                        <div className="space-y-1">
                            <Label htmlFor="plan-brands">Only for these brands (optional)</Label>
                            <Input
                                id="plan-brands"
                                placeholder="Separate with commas; leave empty for every brand"
                                value={draft.brands}
                                onChange={(e) => set({ brands: e.target.value })}
                            />
                        </div>
                        <fieldset className="space-y-1">
                            <legend className="text-sm font-medium">
                                Only for these products (optional)
                            </legend>
                            <div className="max-h-40 space-y-1 overflow-y-auto rounded border p-2">
                                {products.map((product: any) => (
                                    <label key={product.courseId} className="flex items-center gap-2 text-sm">
                                        <input
                                            type="checkbox"
                                            checked={draft.productIds.includes(product.courseId)}
                                            onChange={(e) =>
                                                set({
                                                    productIds: e.target.checked
                                                        ? [...draft.productIds, product.courseId]
                                                        : draft.productIds.filter((id) => id !== product.courseId),
                                                })
                                            }
                                        />
                                        {product.title}
                                    </label>
                                ))}
                            </div>
                            <p className="text-xs text-muted-foreground">
                                With no brands and no products ticked, the plan is
                                offered on every product.
                            </p>
                        </fieldset>
                        <div className="flex gap-2">
                            <Button type="submit" disabled={busy}>
                                Save plan
                            </Button>
                            <Button type="button" variant="outline" onClick={() => setDraft(null)}>
                                Cancel
                            </Button>
                        </div>
                    </form>
                )}
            </div>
        </DashboardContent>
    );
}
