"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import { PROOF_CHECKS, allChecksDone, type CheckResult, type ProofDetails, type ProofStatus } from "@/lib/proof";
import type { PhysicalDetails } from "@/lib/product-details";
import { MAX_VARIANTS, allCombinations, choicesText, parseChoice } from "@/lib/product-variants";

const STATUS_TEXT: Record<ProofStatus, { label: string; help: string }> = {
    draft: { label: "Draft", help: "Not ready. Order a proof copy to your own address, as a customer would, then record it here." },
    proof_ordered: { label: "Proof ordered", help: "Waiting for the proof. When it arrives, work through the checks below, then approve it." },
    approved: { label: "Approved", help: "The proof passed. It is not on sale yet: press Put on sale when you are ready." },
    live: { label: "Live", help: "On sale. Changing the printer or the print file takes it back to Proof ordered, because a new setup needs a new proof." },
};

const smallButton = "border-black bg-white text-black hover:bg-neutral-200 hover:text-black";

/** Stock for each combination of the "pick one" options: a Medium in black counted apart from a Large in white. */
function VariantStock({ physical, onChange }: { physical: PhysicalDetails; onChange: (next: PhysicalDetails) => void }) {
    // The choices as they stand in the boxes, which may not be saved yet.
    const options = (physical.options ?? []).map((o: any) =>
        o.kind === "choice"
            ? { ...o, choices: (Array.isArray(o.choices) ? o.choices : String(o.choices ?? "").split(",")).map((c: string) => parseChoice(c).name).filter(Boolean) }
            : o,
    );
    const combos = allCombinations(options as any);
    const picks = options.filter((o: any) => o.kind === "choice");
    const on = !!physical.variants?.length;
    if (!picks.length) return null;
    const stockOf = (values: string[]) => physical.variants?.find((v) => v.values.join("|") === values.join("|"))?.stock;
    const setStock = (values: string[], stock: number | null) =>
        onChange({ ...physical, variants: combos.map((c) => ({ values: c, stock: c.join("|") === values.join("|") ? stock : (stockOf(c) ?? null) })) });
    return (
        <div className="space-y-2 rounded border p-2" data-testid="variant-stock">
            <label className="flex items-start gap-2 text-sm">
                <input
                    type="checkbox"
                    className="mt-1"
                    checked={on}
                    disabled={!combos.length}
                    onChange={(e) => onChange({ ...physical, variants: e.target.checked ? combos.map((values) => ({ values, stock: 0 })) : undefined })}
                />
                <span>
                    <strong>Count stock for each combination</strong> ({picks.map((o: any) => o.label || "choice").join(" × ")}). Replaces the single stock number.
                    {!combos.length && ` Needs at least two choices, and no more than ${MAX_VARIANTS} combinations.`}
                </span>
            </label>
            {on && (
                <table className="text-sm">
                    <thead>
                        <tr className="border-b text-left">
                            {picks.map((o: any, i: number) => (
                                <th key={i} className="py-1 pr-4">{o.label}</th>
                            ))}
                            <th className="py-1">In stock (empty = made to order)</th>
                        </tr>
                    </thead>
                    <tbody>
                        {combos.map((values) => (
                            <tr key={values.join("|")} className="border-b" data-testid="variant-row">
                                {values.map((v, i) => (
                                    <td key={i} className="py-1 pr-4">{v}</td>
                                ))}
                                <td className="py-1">
                                    <input
                                        aria-label={`Stock of ${values.join(", ")}`}
                                        className="w-24 rounded border border-black p-1"
                                        type="number"
                                        min="0"
                                        step="1"
                                        value={stockOf(values) ?? ""}
                                        onChange={(e) => setStock(values, e.target.value === "" ? null : Math.max(0, Math.floor(Number(e.target.value))))}
                                    />
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
        </div>
    );
}

/**
 * Who prints a physical item, what the printer needs to know, and proof approval (Draft -> Proof ordered -> Approved -> Live).
 * Nothing here saves by itself: the product page's Save does it. With proof tracking on, the item can only be bought when it is Live.
 */
export function ProductPrinting({ physical, onChange }: { physical: PhysicalDetails; onChange: (next: PhysicalDetails) => void }) {
    const fetch = useGraphQLFetch();
    const [partners, setPartners] = useState<{ partnerId: string; name: string }[]>([]);
    useEffect(() => {
        fetch
            .setPayload({ query: `query { p: getPrintPartners }` })
            .build()
            .exec()
            .then((r: any) => setPartners(r?.p?.partners ?? []))
            .catch(() => setPartners([]));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const setOption = (index: number, changes: Record<string, unknown>) =>
        onChange({ ...physical, options: (physical.options ?? []).map((o, j) => (j === index ? { ...o, ...changes } : o)) as any });

    const proof: ProofDetails | undefined = physical.proof;
    const setProof = (changes: Partial<ProofDetails>) =>
        onChange({ ...physical, proof: { tracked: true, status: "draft", checks: {}, ...(proof ?? {}), ...changes } as ProofDetails });
    const done = proof ? allChecksDone(proof.checks ?? {}) : false;

    return (
        <div className="space-y-4 rounded-md border p-3" data-testid="product-printing">
            <p className="font-medium">Printing</p>
            <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                    <Label htmlFor="print-partner">Printed by</Label>
                    <select
                        id="print-partner"
                        className="w-full rounded-md border border-black bg-white p-2 text-sm"
                        value={physical.partnerId ?? ""}
                        onChange={(e) => onChange({ ...physical, partnerId: e.target.value || undefined })}
                    >
                        <option value="">Not set</option>
                        {partners.map((p) => (
                            <option key={p.partnerId} value={p.partnerId}>
                                {p.name}
                            </option>
                        ))}
                    </select>
                    <p className="text-xs text-muted-foreground">
                        Add partners under <a className="underline" href="/dashboard/printing">Printing</a>.
                    </p>
                </div>
                <div className="space-y-1">
                    <Label htmlFor="print-file">Print file (web address)</Label>
                    <Input id="print-file" type="url" placeholder="https://" value={physical.printFile ?? ""} onChange={(e) => onChange({ ...physical, printFile: e.target.value })} />
                </div>
                <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="print-spec">Size, paper, finish and other details for the printer</Label>
                    <Textarea id="print-spec" rows={3} value={physical.spec ?? ""} onChange={(e) => onChange({ ...physical, spec: e.target.value })} />
                </div>
            </div>

            <div className="space-y-2" data-testid="product-options">
                <p className="text-sm font-semibold">Choices for the buyer at checkout</p>
                <p className="text-xs text-muted-foreground">
                    For example a size, a colour, signed or not, a dedication. The answers go on the order and its job sheet. Up to 6. To charge more for a
                    choice, add it in brackets: <code>S, M, L, XL (+3), XXL (+5)</code>. Extra charges apply to one-time prices.
                </p>
                {(physical.options ?? []).map((o, i) => (
                    <div key={i} className="grid items-end gap-2 rounded border p-2 sm:grid-cols-[1fr_9rem_1fr_auto_auto]">
                        <Input aria-label="Question" placeholder="Question, e.g. Dedication" value={o.label} onChange={(e) => setOption(i, { label: e.target.value })} />
                        <select aria-label="Kind of answer" className="rounded-md border border-black bg-white p-2 text-sm" value={o.kind} onChange={(e) => setOption(i, { kind: e.target.value as any })}>
                            <option value="text">Type an answer</option>
                            <option value="choice">Pick one</option>
                            <option value="yesno">Yes or no</option>
                        </select>
                        {o.kind === "choice" ? (
                            <Input aria-label="Choices" placeholder="Choices, separated by commas" value={Array.isArray(o.choices) ? choicesText(o as any) : (o.choices as any) ?? ""} onChange={(e) => setOption(i, { choices: e.target.value as any, extras: undefined })} />
                        ) : (
                            <Input aria-label="Extra price" type="number" min="0" step="0.01" placeholder={o.kind === "yesno" ? "Extra if Yes ($)" : "Extra if filled in ($)"} value={(o as any).extra ?? ""} onChange={(e) => setOption(i, { extra: e.target.value === "" ? undefined : Number(e.target.value) })} />
                        )}
                        <label className="flex items-center gap-1 text-sm">
                            <input type="checkbox" checked={o.required} onChange={(e) => setOption(i, { required: e.target.checked })} />
                            Required
                        </label>
                        <Button type="button" variant="outline" className={smallButton} onClick={() => onChange({ ...physical, options: (physical.options ?? []).filter((_, j) => j !== i) })}>
                            Remove
                        </Button>
                    </div>
                ))}
                <VariantStock physical={physical} onChange={onChange} />
                {(physical.options ?? []).length < 6 && (
                    <Button type="button" variant="outline" className={smallButton} onClick={() => onChange({ ...physical, options: [...(physical.options ?? []), { label: "", kind: "text", required: false }] })}>
                        Add a choice
                    </Button>
                )}
            </div>

            <div className="space-y-2" data-testid="product-proof">
                <label className="flex items-start gap-2 text-sm">
                    <input
                        type="checkbox"
                        className="mt-1"
                        checked={proof?.tracked === true}
                        onChange={(e) => onChange({ ...physical, proof: e.target.checked ? ({ tracked: true, status: "draft", checks: {}, ...(proof ?? {}) } as ProofDetails) : undefined })}
                    />
                    <span>
                        <strong>Check a proof before selling.</strong> The item cannot be bought until its proof is approved and you put it on sale.
                    </span>
                </label>
                {proof?.tracked && (
                    <>
                        <p className="text-sm" data-testid="proof-status">
                            Status: <strong>{STATUS_TEXT[proof.status].label}</strong>
                            {proof.orderedAt ? ` · proof ordered ${proof.orderedAt}` : ""}
                            {proof.approvedAt ? ` · approved ${proof.approvedAt}` : ""}
                            <br />
                            <span className="text-muted-foreground">{STATUS_TEXT[proof.status].help}</span>
                        </p>
                        <table className="w-full text-sm">
                            <tbody>
                                {PROOF_CHECKS.map((c) => (
                                    <tr key={c.key} className="border-b">
                                        <td className="py-1 pr-2">{c.label}</td>
                                        <td className="py-1">
                                            <select
                                                className="rounded border border-black bg-white p-1"
                                                aria-label={c.label}
                                                value={proof.checks?.[c.key] ?? ""}
                                                onChange={(e) => setProof({ checks: { ...(proof.checks ?? {}), [c.key]: e.target.value as CheckResult } })}
                                            >
                                                <option value="">Not checked</option>
                                                <option value="ok">OK</option>
                                                <option value="na">Does not apply</option>
                                            </select>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        <div className="space-y-1">
                            <Label htmlFor="proof-notes">Notes on the proof (what you saw, delivery days, cost)</Label>
                            <Textarea id="proof-notes" rows={3} value={proof.notes ?? ""} onChange={(e) => setProof({ notes: e.target.value })} />
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {proof.status === "draft" && (
                                <Button type="button" variant="outline" className={smallButton} onClick={() => setProof({ status: "proof_ordered" })}>
                                    I have ordered a proof
                                </Button>
                            )}
                            {proof.status === "proof_ordered" && (
                                <>
                                    <Button type="button" variant="outline" className={smallButton} disabled={!done} title={done ? "" : "Mark every check OK or Does not apply first"} onClick={() => setProof({ status: "approved" })}>
                                        Approve the proof
                                    </Button>
                                    <Button type="button" variant="outline" className={smallButton} onClick={() => setProof({ status: "draft" })}>
                                        Back to draft
                                    </Button>
                                </>
                            )}
                            {proof.status === "approved" && (
                                <>
                                    <Button type="button" variant="outline" className={smallButton} onClick={() => setProof({ status: "live" })}>
                                        Put on sale
                                    </Button>
                                    <Button type="button" variant="outline" className={smallButton} onClick={() => setProof({ status: "proof_ordered" })}>
                                        Back to the proof stage
                                    </Button>
                                </>
                            )}
                            {proof.status === "live" && (
                                <Button type="button" variant="outline" className={smallButton} onClick={() => setProof({ status: "approved" })}>
                                    Take off sale
                                </Button>
                            )}
                        </div>
                        <p className="text-xs text-muted-foreground">These changes apply when you press Save.</p>
                    </>
                )}
            </div>
        </div>
    );
}
