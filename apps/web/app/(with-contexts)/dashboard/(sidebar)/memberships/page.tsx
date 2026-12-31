"use client";

import { planPriceText, taxOf } from "@courselit/utils";
import { useCallback, useContext, useEffect, useState } from "react";
import { SiteInfoContext } from "@components/contexts";
import DashboardContent from "@components/admin/dashboard-content";
import { Button } from "@/components/ui/button";
import { useToast } from "@courselit/components-library";
import { UIConstants } from "@courselit/common-models";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import { TOAST_TITLE_ERROR } from "@ui-config/strings";
import { PRODUCT_KINDS } from "@/lib/product-kinds";
import { Subscribers } from "./subscribers";

const { permissions } = UIConstants;

type Rule = { all: boolean; brands: string[]; kinds: string[] };
type Plan = {
    planId: string;
    name: string;
    type: string;
    isDefault?: boolean;
    inherited?: boolean;
    members: number;
    oneTimeAmount?: number;
    subscriptionMonthlyAmount?: number;
    subscriptionYearlyAmount?: number;
    emiAmount?: number;
    includedProducts: number;
    includes: Rule;
};
type Tier = { communityId: string; name: string; members: number; plans: Plan[]; enabled?: boolean };
type PlanForm = { name: string; price: string; period: string } & Rule;

const same = (a: string[], b: string) => a.some((x) => x.toLowerCase() === b.toLowerCase());
const toggle = (list: string[], value: string, on: boolean) => (on ? [...list, value] : list.filter((x) => x.toLowerCase() !== value.toLowerCase()));

/** "Prices include GST.", or nothing when the business is not registered for a tax. */
function TaxNote() {
    const tax = taxOf(useContext(SiteInfoContext));
    return tax ? <p className="text-sm text-neutral-500">Prices include {tax.name}.</p> : null;
}

/** The "what does it include" choices, used for every plan and for new ones. */
function RuleEditor({ rule, brands, onChange, idPrefix }: { rule: Rule; brands: string[]; onChange: (r: Rule) => void; idPrefix: string }) {
    const [newBrand, setNewBrand] = useState("");
    // Brands with no products yet are listed too, and a brand not made yet can be added here: its products join when they are published.
    const shown = [...brands, ...rule.brands.filter((b) => !same(brands, b))];
    const addBrand = () => {
        const b = newBrand.trim();
        if (b && !same(rule.brands, b)) onChange({ ...rule, brands: [...rule.brands, b] });
        setNewBrand("");
    };
    return (
        <fieldset className="space-y-1 text-sm">
            <legend className="font-medium">Includes (on top of any products ticked inside the plan)</legend>
            <label className="flex items-center gap-2">
                <input type="checkbox" checked={rule.all} onChange={(e) => onChange({ ...rule, all: e.target.checked })} />
                Everything: every published product (all access)
            </label>
            {!rule.all && (
                <>
                    <p className="pt-1 text-neutral-600">Whole kinds of product (including ones you publish later):</p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                        {PRODUCT_KINDS.map((k) => (
                            <label key={k.value} className="flex items-center gap-2">
                                <input id={`${idPrefix}-kind-${k.value}`} type="checkbox" checked={rule.kinds.includes(k.value)} onChange={(e) => onChange({ ...rule, kinds: toggle(rule.kinds, k.value, e.target.checked) })} />
                                {k.label}s
                            </label>
                        ))}
                    </div>
                    <p className="pt-1 text-neutral-600">Whole brands (including ones with no products yet):</p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                        {shown.map((b) => (
                            <label key={b} className="flex items-center gap-2">
                                <input type="checkbox" checked={same(rule.brands, b)} onChange={(e) => onChange({ ...rule, brands: toggle(rule.brands, b, e.target.checked) })} />
                                {b}
                            </label>
                        ))}
                        <span className="flex items-center gap-1">
                            <input
                                id={`${idPrefix}-new-brand`}
                                aria-label="Add a brand"
                                placeholder="Add a brand"
                                value={newBrand}
                                onChange={(e) => setNewBrand(e.target.value)}
                                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addBrand(); } }}
                                className="w-36 rounded border px-2 py-0.5"
                            />
                            <Button type="button" size="sm" variant="outline" onClick={addBrand} disabled={!newBrand.trim()}>Add</Button>
                        </span>
                    </div>
                    {!rule.kinds.length && !rule.brands.length && <p className="text-neutral-500">Nothing ticked: this plan gives only the products ticked inside it (limited access to what you choose).</p>}
                </>
            )}
        </fieldset>
    );
}

const summary = (r: Rule) =>
    r.all ? "everything" : [...r.kinds.map((k) => (PRODUCT_KINDS.find((x) => x.value === k)?.label ?? k) + "s"), ...r.brands].join(", ") || "only products ticked inside the plan";

/**
 * Memberships: a membership (a community) can have several plans, each with its own price, billing period (monthly or
 * yearly) and access: everything, whole kinds of product (music, books, courses…), whole brands, or only the products
 * ticked inside the plan. New releases of an included kind or brand reach members at once.
 */
export default function MembershipsPage() {
    const siteinfo = useContext(SiteInfoContext);
    const currency = siteinfo.currencyISOCode || "aud";
    const fetch = useGraphQLFetch();
    const { toast } = useToast();
    const [tiers, setTiers] = useState<Tier[]>([]);
    const [brands, setBrands] = useState<string[]>([]);
    const [busy, setBusy] = useState("");
    // The membership whose people are listed.
    const [peopleOf, setPeopleOf] = useState("");
    const [newMembership, setNewMembership] = useState<(PlanForm & { membership: string }) | null>(null);
    const [addingTo, setAddingTo] = useState<{ communityId: string; form: PlanForm } | null>(null);

    const load = useCallback(async () => {
        try {
            const r = await fetch.setPayload({ query: `query { t: getMembershipTiers }` }).build().exec();
            setTiers(r?.t?.tiers ?? []);
            setBrands(r?.t?.brands ?? []);
        } catch (err: any) {
            toast({ title: TOAST_TITLE_ERROR, description: err.message, variant: "destructive" });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => {
        void load();
    }, [load]);

    const run = async (key: string, query: string, variables: any, done: string) => {
        setBusy(key);
        try {
            await fetch.setPayload({ query, variables }).build().exec();
            toast({ title: "Done", description: done });
            await load();
            return true;
        } catch (err: any) {
            toast({ title: TOAST_TITLE_ERROR, description: err.message, variant: "destructive" });
            return false;
        } finally {
            setBusy("");
        }
    };

    const changePlan = (communityId: string, planId: string, f: (p: Plan) => Plan) =>
        setTiers((list) => list.map((t) => (t.communityId === communityId ? { ...t, plans: t.plans.map((p) => (p.planId === planId ? f(p) : p)) } : t)));

    const savePlan = (p: Plan) =>
        run(p.planId, `mutation ($id: String!, $a: Boolean!, $b: [String], $k: [String]) { r: setPlanIncludes(planId: $id, all: $a, brands: $b, kinds: $k) }`, { id: p.planId, a: p.includes.all, b: p.includes.brands, k: p.includes.kinds }, "Saved. Current members of this plan now have everything it includes.");

    const blank = (): PlanForm => ({ name: "", price: "", period: "monthly", all: false, brands: [], kinds: [] });

    const planFields = (f: PlanForm, set: (f: PlanForm) => void, prefix: string) => (
        <>
            <label className="block text-sm">
                Plan name
                <input className="mt-1 w-full rounded border p-2" value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} placeholder="e.g. Music, Books and courses, All access" required />
            </label>
            <div className="flex flex-wrap gap-3">
                <label className="block text-sm">
                    Billed
                    <select className="mt-1 block rounded border p-2" value={f.period} onChange={(e) => set({ ...f, period: e.target.value })} data-testid="plan-period">
                        <option value="monthly">every month</option>
                        <option value="yearly">every year</option>
                        <option value="free">free (no payment)</option>
                    </select>
                </label>
                {f.period !== "free" && (
                    <label className="block text-sm">
                        Price
                        <input className="mt-1 w-32 rounded border p-2" type="number" min="0.01" step="0.01" value={f.price} onChange={(e) => set({ ...f, price: e.target.value })} required />
                    </label>
                )}
            </div>
            {f.period === "free" ? (
                <p className="text-sm text-neutral-600" data-testid="free-plan-note">
                    A free plan gives its community (posts and members) and My Calendar, and no products. People who sign in can join at once.
                </p>
            ) : (
                <>
                    <RuleEditor rule={{ all: f.all, brands: f.brands, kinds: f.kinds }} brands={brands} idPrefix={prefix} onChange={(r) => set({ ...f, ...r })} />
                    <TaxNote />
                </>
            )}
        </>
    );

    return (
        <DashboardContent breadcrumbs={[{ label: "Memberships", href: "#" }]} permissions={[permissions.manageSettings]}>
            <div className="space-y-4" data-testid="memberships">
                <h1 className="text-4xl font-semibold">Memberships</h1>
                <p className="text-muted-foreground">
                    A membership is a community with plans. Each plan has its own price, is billed monthly or yearly (or is free: the community and My Calendar only), and gives its own access: everything, whole kinds of
                    product (music, books, courses…), whole brands, or only the products ticked inside the plan. New releases of an included kind or brand reach members
                    at once. When someone&apos;s plan ends, what it included ends with it.
                </p>

                {!newMembership && (
                    <Button size="sm" onClick={() => setNewMembership({ ...blank(), membership: "" })} data-testid="new-membership">
                        New membership…
                    </Button>
                )}
                {newMembership && (
                    <form
                        className="space-y-2 rounded-md border bg-white p-4 text-black"
                        data-no-guard
                        data-testid="new-membership-form"
                        onSubmit={async (e) => {
                            e.preventDefault();
                            const f = newMembership;
                            const ok = await run("new", `mutation ($n: String!, $pn: String, $p: Float!, $t: String!, $a: Boolean!, $b: [String], $k: [String]) { r: createMembership(name: $n, planName: $pn, price: $p, period: $t, all: $a, brands: $b, kinds: $k) }`, { n: f.membership, pn: f.name, p: f.period === "free" ? 0 : Number(f.price), t: f.period, a: f.all, b: f.brands, k: f.kinds }, f.period === "free" ? "Free membership created. Open its community page (link on its card) to switch it on and write its welcome." : "Membership created with its first plan. Add more plans (other prices or access) from its card. Set up Stripe in Settings → Payment to take payments.");
                            if (ok) setNewMembership(null);
                        }}
                    >
                        <h2 className="text-xl font-semibold">New membership</h2>
                        <label className="block text-sm">
                            Membership name
                            <input className="mt-1 w-full rounded border p-2" value={newMembership.membership} onChange={(e) => setNewMembership({ ...newMembership, membership: e.target.value })} placeholder="e.g. Example Club" required />
                        </label>
                        <p className="text-sm font-medium">Its first plan</p>
                        {planFields(newMembership, (f) => setNewMembership({ ...f, membership: newMembership.membership }), "new")}
                        <div className="flex gap-2">
                            <Button type="submit" size="sm" disabled={busy === "new"}>
                                Create membership
                            </Button>
                            <Button type="button" size="sm" variant="outline" onClick={() => setNewMembership(null)}>
                                Cancel
                            </Button>
                        </div>
                    </form>
                )}
                {tiers.length === 0 && !newMembership && <p>No memberships yet.</p>}

                {tiers.map((t) => (
                    <div key={t.communityId} className="space-y-3 rounded-md border bg-white p-4 text-black" data-testid="tier">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h2 className="text-xl font-semibold">{t.name}</h2>
                            <span className="text-sm text-neutral-600">
                                {t.members} active member{t.members === 1 ? "" : "s"} ·{" "}
                                <a className="underline" href={`/dashboard/community/${t.communityId}/manage`}>
                                    community page{t.enabled ? "" : " (switched off)"}
                                </a>
                            </span>
                        </div>
                        <Button type="button" size="sm" variant="outline" onClick={() => setPeopleOf(peopleOf === t.communityId ? "" : t.communityId)} data-testid="show-subscribers">
                            {peopleOf === t.communityId ? "Hide subscribers" : "Subscribers and plan moves"}
                        </Button>
                        {peopleOf === t.communityId && <Subscribers communityId={t.communityId} plans={t.plans} onMoved={() => void load()} />}
                        {t.plans.map((p) => (
                            <form
                                key={p.planId}
                                className="space-y-2 rounded border p-3"
                                data-testid="plan"
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    void savePlan(p);
                                }}
                            >
                                <div className="flex flex-wrap items-baseline justify-between gap-2">
                                    <h3 className="font-semibold">
                                        {p.name} <span className="font-normal text-neutral-600">({planPriceText(p, currency)})</span>
                                    </h3>
                                    <span className="text-sm text-neutral-600">
                                        {p.type === "free" ? (
                                            <>
                                                {p.members} member{p.members === 1 ? "" : "s"}
                                            </>
                                        ) : (
                                            <>
                                                {p.members} subscriber{p.members === 1 ? "" : "s"} · includes {summary(p.includes)}
                                                {p.includedProducts ? ` + ${p.includedProducts} ticked product${p.includedProducts === 1 ? "" : "s"}` : ""}
                                            </>
                                        )}
                                    </span>
                                </div>
                                {p.inherited && <p className="text-xs text-neutral-500">This plan uses the membership&apos;s older rule. Saving gives it its own.</p>}
                                {p.type === "free" ? (
                                    <p className="text-sm text-neutral-600">Free: the community and My Calendar, no products.</p>
                                ) : (
                                    <>
                                        <RuleEditor rule={p.includes} brands={brands} idPrefix={p.planId} onChange={(r) => changePlan(t.communityId, p.planId, (x) => ({ ...x, includes: r }))} />
                                        <Button type="submit" size="sm" disabled={busy === p.planId}>
                                            Save plan
                                        </Button>
                                    </>
                                )}
                            </form>
                        ))}
                        {addingTo?.communityId === t.communityId ? (
                            <form
                                className="space-y-2 rounded border border-dashed p-3"
                                data-no-guard
                                data-testid="add-plan-form"
                                onSubmit={async (e) => {
                                    e.preventDefault();
                                    const f = addingTo.form;
                                    const ok = await run("add", `mutation ($c: String!, $n: String!, $p: Float!, $t: String!, $a: Boolean!, $b: [String], $k: [String]) { r: addMembershipPlan(communityId: $c, name: $n, price: $p, period: $t, all: $a, brands: $b, kinds: $k) }`, { c: t.communityId, n: f.name, p: f.period === "free" ? 0 : Number(f.price), t: f.period, a: f.all, b: f.brands, k: f.kinds }, "Plan added.");
                                    if (ok) setAddingTo(null);
                                }}
                            >
                                <p className="font-medium">Add a plan to {t.name}</p>
                                {planFields(addingTo.form, (f) => setAddingTo({ communityId: t.communityId, form: f }), "add-" + t.communityId)}
                                <div className="flex gap-2">
                                    <Button type="submit" size="sm" disabled={busy === "add"}>
                                        Add plan
                                    </Button>
                                    <Button type="button" size="sm" variant="outline" onClick={() => setAddingTo(null)}>
                                        Cancel
                                    </Button>
                                </div>
                            </form>
                        ) : (
                            <Button type="button" size="sm" variant="outline" onClick={() => setAddingTo({ communityId: t.communityId, form: blank() })} data-testid="add-plan">
                                Add a plan…
                            </Button>
                        )}
                    </div>
                ))}
            </div>
        </DashboardContent>
    );
}
