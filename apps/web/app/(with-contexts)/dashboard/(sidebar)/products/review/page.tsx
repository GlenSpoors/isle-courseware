"use client";

import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import DashboardContent from "@components/admin/dashboard-content";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@courselit/components-library";
import { UIConstants } from "@courselit/common-models";
import { checkPermission } from "@courselit/utils";
import { ProfileContext } from "@components/contexts";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import { TOAST_TITLE_ERROR, TOAST_TITLE_SUCCESS } from "@ui-config/strings";
import { PRODUCT_KINDS, kindLabel, kindOf } from "@/lib/product-kinds";

const { permissions } = UIConstants;

const QUERY = `
    query {
        products: getProducts(page: 1, limit: 500, filterBy: [COURSE, MEDIA]) {
            courseId title slug type kind brand published privacy
            customers
            creatorId
            user { name email }
            defaultPaymentPlan
            paymentPlans { planId type oneTimeAmount emiAmount emiTotalInstallments subscriptionMonthlyAmount subscriptionYearlyAmount }
            lessons { lessonId published }
        }
    }
`;

type Person = { userId?: string; name?: string; email?: string };
const nameOf = (p?: Person) => p?.name || p?.email || "";

type Row = {
    courseId: string;
    title: string;
    type: string;
    kind?: string;
    brand?: string;
    published: boolean;
    privacy: string;
    customers?: number;
    creatorId: string;
    user?: Person;
    defaultPaymentPlan?: string;
    paymentPlans?: any[];
    lessons?: { lessonId: string; published?: boolean }[];
};

const priceOf = (row: Row) => {
    const plan =
        row.paymentPlans?.find((p) => p.planId === row.defaultPaymentPlan) ??
        row.paymentPlans?.[0];
    if (!plan) return null;
    const type = String(plan.type).toLowerCase();
    if (type === "free") return "Free";
    if (type === "onetime") return `${plan.oneTimeAmount}`;
    if (type === "emi") return `${plan.emiAmount} × ${plan.emiTotalInstallments}`;
    if (plan.subscriptionMonthlyAmount) return `${plan.subscriptionMonthlyAmount}/mo`;
    if (plan.subscriptionYearlyAmount) return `${plan.subscriptionYearlyAmount}/yr`;
    return type;
};

/** What is wrong with a product that people are meant to be able to get. */
const issuesOf = (row: Row): string[] => {
    const issues: string[] = [];
    const total = row.lessons?.length ?? 0;
    const live = row.lessons?.filter((l) => l.published).length ?? 0;
    if (row.published && total === 0) issues.push("nothing in it");
    else if (row.published && live === 0) issues.push("no published items");
    if (row.published && !row.paymentPlans?.length) issues.push("no pricing plan");
    if (row.published && row.privacy.toLowerCase() !== "public") issues.push("not listed publicly");
    if (!row.published && row.privacy.toLowerCase() === "public") issues.push("public but a draft");
    return issues;
};

type SortKey = "title" | "kind" | "brand" | "owner" | "status" | "items" | "issues";

/**
 * Every product on one page, to review what is published and visible, spot what
 * is wrong, and change several at once.
 */
export default function ReviewProductsPage() {
    const { toast } = useToast();
    const fetch = useGraphQLFetch();
    const { profile } = useContext(ProfileContext);
    const mayChangeOwner = checkPermission(profile?.permissions ?? [], [permissions.manageAnyCourse]);
    const [rows, setRows] = useState<Row[]>([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [selected, setSelected] = useState<string[]>([]);
    const [search, setSearch] = useState("");
    const [kind, setKind] = useState("");
    const [brand, setBrand] = useState("");
    const [owner, setOwner] = useState("");
    const [status, setStatus] = useState("");
    // Who a product can be given to; empty for someone who manages only their own products.
    const [people, setPeople] = useState<Person[]>([]);
    const [issuesOnly, setIssuesOnly] = useState(false);
    const [sort, setSort] = useState<{ key: SortKey; down: boolean }>({ key: "title", down: false });
    const [bulkBrand, setBulkBrand] = useState("");

    const load = useCallback(async () => {
        try {
            const response = await fetch.setPayload({ query: QUERY }).build().exec();
            setRows(response?.products ?? []);
        } catch (err: any) {
            toast({ title: TOAST_TITLE_ERROR, description: err.message, variant: "destructive" });
        } finally {
            setLoading(false);
        }
    }, [fetch, toast]);

    useEffect(() => {
        void load();
        if (mayChangeOwner) {
            fetch.setPayload({ query: "query { people: getProductOwners { userId name email } }" }).build().exec()
                .then((r: any) => setPeople(r?.people ?? []))
                .catch((err: any) => toast({ title: TOAST_TITLE_ERROR, description: err.message, variant: "destructive" }));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const brands = useMemo(
        () => Array.from(new Set(rows.map((r) => r.brand).filter(Boolean))).sort() as string[],
        [rows],
    );

    const owners = useMemo(
        () => Array.from(new Map(rows.map((r) => [r.creatorId, nameOf(r.user) || "(unknown)"]))).sort((a, b) => a[1].localeCompare(b[1])),
        [rows],
    );

    const shown = useMemo(() => {
        const needle = search.trim().toLowerCase();
        const filtered = rows.filter((row) => {
            if (needle && !row.title.toLowerCase().includes(needle)) return false;
            if (kind && kindOf(row) !== kind) return false;
            if (brand && (row.brand ?? "") !== (brand === "-" ? "" : brand)) return false;
            if (owner && row.creatorId !== owner) return false;
            if (status === "published" && !row.published) return false;
            if (status === "draft" && row.published) return false;
            if (status === "invisible" && !(row.published && row.privacy.toLowerCase() !== "public")) return false;
            if (issuesOnly && issuesOf(row).length === 0) return false;
            return true;
        });
        const value = (row: Row): string | number => {
            switch (sort.key) {
                case "kind": return kindOf(row);
                case "brand": return (row.brand ?? "").toLowerCase();
                case "owner": return nameOf(row.user).toLowerCase();
                case "status": return `${row.published ? 1 : 0}${row.privacy}`;
                case "items": return row.lessons?.filter((l) => l.published).length ?? 0;
                case "issues": return issuesOf(row).length;
                default: return row.title.toLowerCase();
            }
        };
        return filtered.sort((a, b) => {
            const x = value(a), y = value(b);
            const result = x < y ? -1 : x > y ? 1 : 0;
            return sort.down ? -result : result;
        });
    }, [rows, search, kind, brand, owner, status, issuesOnly, sort]);

    const toggleSort = (key: SortKey) =>
        setSort((s) => (s.key === key ? { key, down: !s.down } : { key, down: false }));

    // ---- changing several at once ----
    const apply = async (fields: string, variables: Record<string, unknown>, declare: string) => {
        if (!selected.length) return;
        setBusy(true);
        try {
            for (const id of selected) {
                await fetch
                    .setPayload({
                        query: `mutation ($id: String!${declare}) { updateCourse(courseData: { id: $id, ${fields} }) { courseId } }`,
                        variables: { id, ...variables },
                    })
                    .build()
                    .exec();
            }
            toast({ title: TOAST_TITLE_SUCCESS, description: `Changed ${selected.length} product${selected.length === 1 ? "" : "s"}.` });
            await load();
        } catch (err: any) {
            toast({ title: TOAST_TITLE_ERROR, description: err.message, variant: "destructive" });
        } finally {
            setBusy(false);
        }
    };

    const allShown = shown.map((r) => r.courseId);
    const head = (label: string, key: SortKey) => (
        <button type="button" className="font-semibold underline-offset-2 hover:underline" onClick={() => toggleSort(key)}>
            {label}
            {sort.key === key ? (sort.down ? " ▼" : " ▲") : ""}
        </button>
    );

    const counts = {
        total: rows.length,
        published: rows.filter((r) => r.published).length,
        drafts: rows.filter((r) => !r.published).length,
        issues: rows.filter((r) => issuesOf(r).length).length,
    };

    return (
        <DashboardContent
            breadcrumbs={[
                { label: "Products", href: "/dashboard/products" },
                { label: "Review", href: "#" },
            ]}
            permissions={[permissions.manageAnyCourse, permissions.manageCourse]}
        >
            <div className="space-y-4" data-testid="review-products">
                <div className="flex flex-wrap items-end justify-between gap-2">
                    <div>
                        <h1 className="text-3xl font-semibold">Review products</h1>
                        <p className="mt-1 text-sm text-black">
                            {counts.total} products · {counts.published} published · {counts.drafts} drafts ·{" "}
                            {counts.issues} with something to check
                        </p>
                    </div>
                    <Link href="/dashboard/products">
                        <Button variant="outline">Back to products</Button>
                    </Link>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Input
                        aria-label="Search products"
                        placeholder="Search"
                        className="h-8 w-44"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                    <select aria-label="Filter by kind" className="h-8 rounded border border-black bg-white px-2" value={kind} onChange={(e) => setKind(e.target.value)}>
                        <option value="">All kinds</option>
                        {PRODUCT_KINDS.map((k) => (
                            <option key={k.value} value={k.value}>{k.label}</option>
                        ))}
                    </select>
                    <select aria-label="Filter by brand" className="h-8 rounded border border-black bg-white px-2" value={brand} onChange={(e) => setBrand(e.target.value)}>
                        <option value="">All brands</option>
                        <option value="-">No brand</option>
                        {brands.map((b) => (
                            <option key={b} value={b}>{b}</option>
                        ))}
                    </select>
                    <select aria-label="Filter by owner" className="h-8 rounded border border-black bg-white px-2" value={owner} onChange={(e) => setOwner(e.target.value)}>
                        <option value="">All owners</option>
                        {owners.map(([id, name]) => (
                            <option key={id} value={id}>{name}</option>
                        ))}
                    </select>
                    <select aria-label="Filter by status" className="h-8 rounded border border-black bg-white px-2" value={status} onChange={(e) => setStatus(e.target.value)}>
                        <option value="">Any status</option>
                        <option value="published">Published</option>
                        <option value="draft">Drafts</option>
                        <option value="invisible">Published but not listed</option>
                    </select>
                    <label className="flex items-center gap-1">
                        <input type="checkbox" checked={issuesOnly} onChange={(e) => setIssuesOnly(e.target.checked)} />
                        Only ones with something to check
                    </label>
                </div>

                <div className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
                    <span className="text-black">{selected.length} selected:</span>
                    <Button size="sm" variant="outline" disabled={!selected.length || busy} onClick={() => void apply("published: true", {}, "")}>Publish</Button>
                    <Button size="sm" variant="outline" disabled={!selected.length || busy} onClick={() => void apply("published: false", {}, "")}>Make draft</Button>
                    <Button size="sm" variant="outline" disabled={!selected.length || busy} onClick={() => void apply("privacy: PUBLIC", {}, "")}>List publicly</Button>
                    <Button size="sm" variant="outline" disabled={!selected.length || busy} onClick={() => void apply("privacy: UNLISTED", {}, "")}>Unlist</Button>
                    <select aria-label="Set kind" className="h-8 rounded border border-black bg-white px-2" disabled={!selected.length || busy} value="" onChange={(e) => e.target.value && void apply("kind: $kind", { kind: e.target.value }, ", $kind: String")}>
                        <option value="">Set kind…</option>
                        {PRODUCT_KINDS.map((k) => (
                            <option key={k.value} value={k.value}>{k.label}</option>
                        ))}
                    </select>
                    <Input aria-label="Brand to set" placeholder="Brand" className="h-8 w-32" value={bulkBrand} onChange={(e) => setBulkBrand(e.target.value)} />
                    <Button size="sm" variant="outline" disabled={!selected.length || busy} onClick={() => void apply("brand: $brand", { brand: bulkBrand.trim() }, ", $brand: String")}>Set brand</Button>
                    {mayChangeOwner && (
                        <select aria-label="Set owner" className="h-8 rounded border border-black bg-white px-2" disabled={!selected.length || busy} value="" onChange={(e) => e.target.value && void apply("creatorId: $owner", { owner: e.target.value }, ", $owner: String")}>
                            <option value="">Set owner…</option>
                            {people.map((p) => (
                                <option key={p.userId} value={p.userId}>{p.name && p.email ? `${p.name} (${p.email})` : nameOf(p)}</option>
                            ))}
                        </select>
                    )}
                </div>

                <div className="overflow-x-auto rounded-md border border-black bg-white text-black">
                    <table className="w-full text-sm">
                        <thead className="bg-neutral-50 text-left">
                            <tr>
                                <th className="p-2">
                                    <input
                                        type="checkbox"
                                        aria-label="Select all shown"
                                        checked={shown.length > 0 && selected.length === allShown.length}
                                        onChange={(e) => setSelected(e.target.checked ? allShown : [])}
                                    />
                                </th>
                                <th className="p-2">{head("Title", "title")}</th>
                                <th className="p-2">{head("Kind", "kind")}</th>
                                <th className="p-2">{head("Brand", "brand")}</th>
                                <th className="p-2">{head("Owner", "owner")}</th>
                                <th className="p-2">{head("Status", "status")}</th>
                                <th className="p-2">Price</th>
                                <th className="p-2">{head("Items", "items")}</th>
                                <th className="p-2">Members</th>
                                <th className="p-2">{head("To check", "issues")}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {loading && (
                                <tr><td className="p-3 text-black" colSpan={10}>Loading…</td></tr>
                            )}
                            {!loading && shown.length === 0 && (
                                <tr><td className="p-3 text-black" colSpan={10}>No products match.</td></tr>
                            )}
                            {shown.map((row) => {
                                const issues = issuesOf(row);
                                const total = row.lessons?.length ?? 0;
                                const live = row.lessons?.filter((l) => l.published).length ?? 0;
                                return (
                                    <tr key={row.courseId} className={issues.length ? "bg-amber-50" : ""}>
                                        <td className="p-2">
                                            <input
                                                type="checkbox"
                                                aria-label={`Select ${row.title}`}
                                                checked={selected.includes(row.courseId)}
                                                onChange={(e) =>
                                                    setSelected(e.target.checked ? [...selected, row.courseId] : selected.filter((id) => id !== row.courseId))
                                                }
                                            />
                                        </td>
                                        <td className="p-2 font-medium">
                                            <Link className="hover:underline" href={`/dashboard/product/${row.courseId}`}>{row.title}</Link>
                                        </td>
                                        <td className="p-2">{kindLabel(kindOf(row))}</td>
                                        <td className="p-2">{row.brand || <span className="text-black">-</span>}</td>
                                        <td className="p-2" title={row.user?.email}>{nameOf(row.user) || "-"}</td>
                                        <td className="p-2">
                                            <span className={`rounded border px-1.5 text-xs ${row.published ? "border-black" : "border-dashed"}`}>
                                                {row.published ? "Published" : "Draft"}
                                            </span>{" "}
                                            <span className="text-xs text-black">
                                                {row.privacy.toLowerCase() === "public" ? "listed" : "unlisted"}
                                            </span>
                                        </td>
                                        <td className="p-2">{priceOf(row) ?? <span className="text-black">none</span>}</td>
                                        <td className="p-2">{live}/{total}</td>
                                        <td className="p-2">{row.customers ?? 0}</td>
                                        <td className="p-2">
                                            {issues.length > 0 && (
                                                <span className="flex items-start gap-1 text-amber-800">
                                                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                                    {issues.join("; ")}
                                                </span>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>
        </DashboardContent>
    );
}
