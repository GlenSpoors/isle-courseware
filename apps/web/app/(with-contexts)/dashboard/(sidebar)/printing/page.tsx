"use client";

import { useCallback, useEffect, useState } from "react";
import DashboardContent from "@components/admin/dashboard-content";
import { Button } from "@/components/ui/button";
import { useToast } from "@courselit/components-library";
import { UIConstants } from "@courselit/common-models";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import { TOAST_TITLE_ERROR } from "@ui-config/strings";

const { permissions } = UIConstants;

type Partner = {
    partnerId?: string;
    name: string;
    prints: string[] | string;
    contactName: string;
    email: string;
    phone: string;
    website: string;
    address: string;
    turnaroundDays: number | string | null;
    minimumRun: number | string | null;
    priceNotes: string;
    postsOrders: boolean;
    notes: string;
};
type Supply = { supplyId?: string; name: string; inStock: number | string; reorderAt: number | string; unit: string; supplier: string; notes: string; low?: boolean };

const blankPartner = (): Partner => ({ name: "", prints: "", contactName: "", email: "", phone: "", website: "", address: "", turnaroundDays: "", minimumRun: "", priceNotes: "", postsOrders: false, notes: "" });
const blankSupply = (): Supply => ({ name: "", inStock: "", reorderAt: "", unit: "", supplier: "", notes: "" });
const field = "mt-1 w-full rounded border border-black bg-white p-2 text-sm";

/**
 * Printing: the print partners we use (a giclée studio, a short-run book printer, a disc duplicator, a framer) and the supplies for
 * packing orders (mailers, labels, certificates) with a flag when one is down to its reorder level. Proof approval lives on each product.
 */
export default function PrintingPage() {
    const fetch = useGraphQLFetch();
    const { toast } = useToast();
    const [partners, setPartners] = useState<Partner[]>([]);
    const [supplies, setSupplies] = useState<Supply[]>([]);
    const [editing, setEditing] = useState<Partner | null>(null);
    const [editingSupply, setEditingSupply] = useState<Supply | null>(null);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        try {
            const r = await fetch.setPayload({ query: `query { p: getPrintPartners s: getSupplies }` }).build().exec();
            setPartners(r?.p?.partners ?? []);
            setSupplies(r?.s?.supplies ?? []);
        } catch (err: any) {
            toast({ title: TOAST_TITLE_ERROR, description: err.message, variant: "destructive" });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => {
        void load();
    }, [load]);

    const run = async (query: string, variables: any) => {
        setBusy(true);
        try {
            await fetch.setPayload({ query, variables }).build().exec();
            await load();
            return true;
        } catch (err: any) {
            toast({ title: TOAST_TITLE_ERROR, description: err.message, variant: "destructive" });
            return false;
        } finally {
            setBusy(false);
        }
    };

    const low = supplies.filter((s) => s.low);

    return (
        <DashboardContent breadcrumbs={[{ label: "Printing", href: "#" }]} permissions={[permissions.manageSettings]}>
            <div className="space-y-8" data-testid="printing">
                <h1 className="text-4xl font-semibold">Printing</h1>
                <p className="text-muted-foreground">
                    The businesses that print and make things for you, and the supplies you pack orders with. A product names its printer on its Manage page, where its
                    proof is checked before it can be sold; an order&apos;s job sheet (on the Orders page) tells the printer what to make.
                </p>

                <section className="space-y-3" data-testid="partners">
                    <div className="flex items-center justify-between">
                        <h2 className="text-2xl font-semibold">Print partners</h2>
                        {!editing && (
                            <Button size="sm" onClick={() => setEditing(blankPartner())} data-testid="add-partner">
                                Add a partner…
                            </Button>
                        )}
                    </div>
                    {editing && (
                        <form
                            className="space-y-2 rounded-md border bg-white p-4 text-black"
                            data-no-guard
                            data-testid="partner-form"
                            onSubmit={async (e) => {
                                e.preventDefault();
                                const body = { ...editing, prints: Array.isArray(editing.prints) ? editing.prints : String(editing.prints).split(",").map((x) => x.trim()).filter(Boolean) };
                                if (await run(`mutation ($p: String!) { r: savePrintPartner(partner: $p) }`, { p: JSON.stringify(body) })) setEditing(null);
                            }}
                        >
                            <div className="grid gap-2 sm:grid-cols-2">
                                <label className="text-sm sm:col-span-2">
                                    Name
                                    <input className={field} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} required />
                                </label>
                                <label className="text-sm sm:col-span-2">
                                    What they print or make (separate with commas)
                                    <input className={field} placeholder="giclée art prints, short-run books, CD duplication, framing" value={Array.isArray(editing.prints) ? editing.prints.join(", ") : editing.prints} onChange={(e) => setEditing({ ...editing, prints: e.target.value })} />
                                </label>
                                <label className="text-sm">Contact name<input className={field} value={editing.contactName} onChange={(e) => setEditing({ ...editing, contactName: e.target.value })} /></label>
                                <label className="text-sm">Email<input className={field} type="email" value={editing.email} onChange={(e) => setEditing({ ...editing, email: e.target.value })} /></label>
                                <label className="text-sm">Phone<input className={field} value={editing.phone} onChange={(e) => setEditing({ ...editing, phone: e.target.value })} /></label>
                                <label className="text-sm">Website<input className={field} type="url" placeholder="https://" value={editing.website} onChange={(e) => setEditing({ ...editing, website: e.target.value })} /></label>
                                <label className="text-sm sm:col-span-2">Address<input className={field} value={editing.address} onChange={(e) => setEditing({ ...editing, address: e.target.value })} /></label>
                                <label className="text-sm">Turnaround (days)<input className={field} type="number" min="0" value={editing.turnaroundDays ?? ""} onChange={(e) => setEditing({ ...editing, turnaroundDays: e.target.value })} /></label>
                                <label className="text-sm">Smallest run (copies)<input className={field} type="number" min="0" value={editing.minimumRun ?? ""} onChange={(e) => setEditing({ ...editing, minimumRun: e.target.value })} /></label>
                                <label className="text-sm sm:col-span-2">Prices<textarea className={field} rows={2} value={editing.priceNotes} onChange={(e) => setEditing({ ...editing, priceNotes: e.target.value })} /></label>
                                <label className="flex items-center gap-2 text-sm sm:col-span-2">
                                    <input type="checkbox" checked={editing.postsOrders} onChange={(e) => setEditing({ ...editing, postsOrders: e.target.checked })} />
                                    They can post orders to my customers for me (their job sheet then includes the delivery address)
                                </label>
                                <label className="text-sm sm:col-span-2">Notes<textarea className={field} rows={2} value={editing.notes} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} /></label>
                            </div>
                            <div className="flex gap-2">
                                <Button type="submit" size="sm" disabled={busy}>
                                    {editing.partnerId ? "Update partner" : "Add partner"}
                                </Button>
                                <Button type="button" size="sm" variant="outline" onClick={() => setEditing(null)}>
                                    Cancel
                                </Button>
                            </div>
                        </form>
                    )}
                    {partners.length === 0 && !editing && <p>No print partners yet.</p>}
                    {partners.map((p) => (
                        <div key={p.partnerId} className="rounded-md border bg-white p-3 text-black" data-testid="partner">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <h3 className="text-lg font-semibold">{p.name}</h3>
                                <span className="flex gap-2">
                                    <Button size="sm" variant="outline" onClick={() => setEditing(p)}>Edit</Button>
                                    <Button size="sm" variant="outline" disabled={busy} onClick={() => { if (window.confirm(`Archive ${p.name}? Products and job sheets that name it keep working.`)) void run(`mutation ($id: String!) { r: archivePrintPartner(partnerId: $id) }`, { id: p.partnerId }); }}>Remove</Button>
                                </span>
                            </div>
                            <p className="text-sm">{(Array.isArray(p.prints) ? p.prints : []).join(", ") || "—"}</p>
                            <p className="text-sm text-neutral-600">
                                {[p.contactName, p.email, p.phone, p.website].filter(Boolean).join(" · ")}
                                {p.turnaroundDays ? ` · turnaround ${p.turnaroundDays} days` : ""}
                                {p.minimumRun ? ` · smallest run ${p.minimumRun}` : ""}
                                {p.postsOrders ? " · posts orders for us" : ""}
                            </p>
                            {p.priceNotes && <p className="text-sm">Prices: {p.priceNotes}</p>}
                        </div>
                    ))}
                </section>

                <section className="space-y-3" data-testid="supplies">
                    <div className="flex items-center justify-between">
                        <h2 className="text-2xl font-semibold">Supplies</h2>
                        {!editingSupply && (
                            <Button size="sm" onClick={() => setEditingSupply(blankSupply())} data-testid="add-supply">
                                Add a supply…
                            </Button>
                        )}
                    </div>
                    {low.length > 0 && (
                        <p className="rounded-md border border-amber-600 bg-amber-50 p-2 text-sm text-amber-900" role="status" data-testid="reorder-warning">
                            Time to reorder: {low.map((s) => `${s.name} (${s.inStock} left)`).join(", ")}.
                        </p>
                    )}
                    {editingSupply && (
                        <form
                            className="space-y-2 rounded-md border bg-white p-4 text-black"
                            data-no-guard
                            data-testid="supply-form"
                            onSubmit={async (e) => {
                                e.preventDefault();
                                if (await run(`mutation ($s: String!) { r: saveSupply(supply: $s) }`, { s: JSON.stringify(editingSupply) })) setEditingSupply(null);
                            }}
                        >
                            <div className="grid gap-2 sm:grid-cols-2">
                                <label className="text-sm sm:col-span-2">Name<input className={field} placeholder="e.g. A4 mailers" value={editingSupply.name} onChange={(e) => setEditingSupply({ ...editingSupply, name: e.target.value })} required /></label>
                                <label className="text-sm">In stock<input className={field} type="number" min="0" value={editingSupply.inStock} onChange={(e) => setEditingSupply({ ...editingSupply, inStock: e.target.value })} /></label>
                                <label className="text-sm">Reorder when it falls to<input className={field} type="number" min="0" value={editingSupply.reorderAt} onChange={(e) => setEditingSupply({ ...editingSupply, reorderAt: e.target.value })} /></label>
                                <label className="text-sm">Unit<input className={field} placeholder="mailers, labels, sheets" value={editingSupply.unit} onChange={(e) => setEditingSupply({ ...editingSupply, unit: e.target.value })} /></label>
                                <label className="text-sm">Where to reorder<input className={field} value={editingSupply.supplier} onChange={(e) => setEditingSupply({ ...editingSupply, supplier: e.target.value })} /></label>
                            </div>
                            <div className="flex gap-2">
                                <Button type="submit" size="sm" disabled={busy}>
                                    {editingSupply.supplyId ? "Update supply" : "Add supply"}
                                </Button>
                                <Button type="button" size="sm" variant="outline" onClick={() => setEditingSupply(null)}>
                                    Cancel
                                </Button>
                            </div>
                        </form>
                    )}
                    {supplies.length === 0 && !editingSupply && <p>No supplies listed yet.</p>}
                    {supplies.length > 0 && (
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b text-left">
                                    <th className="p-1">Supply</th>
                                    <th className="p-1 text-right">In stock</th>
                                    <th className="p-1 text-right">Reorder at</th>
                                    <th className="p-1">Reorder from</th>
                                    <th className="p-1"></th>
                                </tr>
                            </thead>
                            <tbody>
                                {supplies.map((s) => (
                                    <tr key={s.supplyId} className="border-b" data-testid="supply">
                                        <td className="p-1">{s.name}{s.unit ? <span className="text-neutral-500"> ({s.unit})</span> : null}</td>
                                        <td className={`p-1 text-right ${s.low ? "font-semibold text-red-700" : ""}`}>{s.inStock}{s.low ? " · reorder" : ""}</td>
                                        <td className="p-1 text-right">{s.reorderAt || "–"}</td>
                                        <td className="p-1">{s.supplier || "–"}</td>
                                        <td className="p-1 text-right whitespace-nowrap">
                                            <Button size="sm" variant="outline" onClick={() => setEditingSupply(s)}>Edit</Button>{" "}
                                            <Button size="sm" variant="outline" disabled={busy} onClick={() => { if (window.confirm(`Delete ${s.name}?`)) void run(`mutation ($id: String!) { r: deleteSupply(supplyId: $id) }`, { id: s.supplyId }); }}>Delete</Button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </section>
            </div>
        </DashboardContent>
    );
}
