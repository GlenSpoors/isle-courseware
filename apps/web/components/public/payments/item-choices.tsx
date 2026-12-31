"use client";

import { countryOf } from "@courselit/utils";
import {
    MAX_LINES,
    MAX_QUANTITY,
    choiceAvailable,
    extraFor,
    linesTotal,
    soldOut,
    variantFor,
} from "@/lib/product-variants";
import { useContext } from "react";
import { SiteInfoContext } from "@components/contexts";
import type { PhysicalDetails, ProductOption } from "@/lib/product-details";

export interface ChoiceLine {
    answers: string[];
    quantity: number;
}
export type CheckoutPhysical = Pick<PhysicalDetails, "options" | "variants" | "stock" | "shipAu" | "shipWorld">;

/** True while a line still lacks a required answer (or picks something that is gone). */
export function linesIncomplete(physical: CheckoutPhysical | undefined, lines: ChoiceLine[]): boolean {
    if (!physical) return false;
    if (soldOut(physical)) return true;
    return lines.some((line) => {
        const missing = (physical.options ?? []).some(
            (o, i) => (o.required || (o.kind === "choice" && !!physical.variants?.length)) && !String(line.answers[i] ?? "").trim(),
        );
        if (missing) return true;
        const variant = variantFor(physical, line.answers);
        if (physical.variants?.length) return !variant || (variant.stock !== null && variant.stock < line.quantity);
        return false;
    });
}

const plus = (symbol: string, n: number) => (n ? ` (+${symbol}${n.toFixed(2)})` : "");

/**
 * What the buyer picks for a physical item: sizes, colours and other options, how many, and further lines for other
 * combinations. Shows the total. The server checks everything again and sets the price itself.
 */
export function ItemChoices({
    physical,
    lines,
    onChange,
    price,
    symbol,
    single = false,
}: {
    physical: CheckoutPhysical;
    lines: ChoiceLine[];
    onChange: (lines: ChoiceLine[]) => void;
    // The one-time price of one item; null when the chosen plan is not a one-time price (then one item, no extras).
    price: number | null;
    symbol: string;
    // One combination only, without the "add another" link (the cart takes them one at a time).
    single?: boolean;
}) {
    const home = countryOf(useContext(SiteInfoContext));
    const options = physical.options ?? [];
    const set = (at: number, change: Partial<ChoiceLine>) => onChange(lines.map((l, i) => (i === at ? { ...l, ...change } : l)));
    const answer = (at: number, optionIndex: number, value: string) => {
        const answers = [...lines[at].answers];
        answers[optionIndex] = value;
        set(at, { answers });
    };
    const box = "mt-1 block w-full rounded border p-2";
    const field = (line: ChoiceLine, at: number, o: ProductOption, i: number) => (
        <label key={i} className="block text-sm">
            {o.label}
            {o.required || (o.kind === "choice" && physical.variants?.length) ? " *" : " (optional)"}
            {price !== null && o.kind !== "choice" ? plus(symbol, o.extra ?? 0) : ""}
            {o.kind === "choice" ? (
                <select className={box} aria-label={o.label} value={line.answers[i] ?? ""} onChange={(e) => answer(at, i, e.target.value)}>
                    <option value="">Choose…</option>
                    {(o.choices ?? []).map((c, k) => {
                        const there = choiceAvailable(physical, line.answers, i, c);
                        return (
                            <option key={c} value={c} disabled={!there}>
                                {c}
                                {price !== null ? plus(symbol, o.extras?.[k] ?? 0) : ""}
                                {there ? "" : " — sold out"}
                            </option>
                        );
                    })}
                </select>
            ) : o.kind === "yesno" ? (
                <select className={box} aria-label={o.label} value={line.answers[i] ?? ""} onChange={(e) => answer(at, i, e.target.value)}>
                    <option value="">Choose…</option>
                    <option value="Yes">Yes</option>
                    <option value="No">No</option>
                </select>
            ) : (
                <input className={box} aria-label={o.label} maxLength={200} value={line.answers[i] ?? ""} onChange={(e) => answer(at, i, e.target.value)} />
            )}
        </label>
    );

    return (
        <div className="mb-6 space-y-3" data-testid="checkout-options">
            <p className="text-sm font-semibold">{options.length ? "Your choices for this item" : "How many"}</p>
            {lines.map((line, at) => {
                const variant = variantFor(physical, line.answers);
                const left = variant ? variant.stock : physical.variants?.length ? null : physical.stock;
                return (
                    <div key={at} className="space-y-2 rounded border p-3" data-testid="choice-line">
                        {options.map((o, i) => field(line, at, o, i))}
                        {price !== null && (
                            <label className="block text-sm">
                                Quantity
                                <select className={box} aria-label="Quantity" value={line.quantity} onChange={(e) => set(at, { quantity: Number(e.target.value) })}>
                                    {Array.from({ length: MAX_QUANTITY }, (_, n) => n + 1).map((n) => (
                                        <option key={n} value={n} disabled={left !== null && left !== undefined && n > left}>
                                            {n}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                            <span className="text-muted-foreground">
                                {left !== null && left !== undefined && left <= 5 ? (left <= 0 ? "Sold out" : `Only ${left} left`) : ""}
                            </span>
                            {price !== null && (
                                <span>
                                    {line.quantity} × {symbol}
                                    {(price + extraFor(options, line.answers)).toFixed(2)}
                                </span>
                            )}
                            {lines.length > 1 && (
                                <button type="button" className="underline" onClick={() => onChange(lines.filter((_, i) => i !== at))}>
                                    Remove
                                </button>
                            )}
                        </div>
                    </div>
                );
            })}
            {price !== null && (
                <>
                    {!single && options.length > 0 && lines.length < MAX_LINES && (
                        <button type="button" className="text-sm underline" data-testid="add-line" onClick={() => onChange([...lines, { answers: [], quantity: 1 }])}>
                            Add another (a different size, colour or wording)
                        </button>
                    )}
                    <p className="text-sm font-semibold" data-testid="items-total">
                        Items: {symbol}
                        {linesTotal(lines.map((l) => ({ quantity: l.quantity, unitPrice: price + extraFor(options, l.answers) }))).toFixed(2)}
                        <span className="font-normal text-muted-foreground">
                            {" "}
                            plus postage: {symbol}
                            {Number(physical.shipAu).toFixed(2)} within {home.name}
                            {physical.shipWorld !== null && physical.shipWorld !== undefined ? `, ${symbol}${Number(physical.shipWorld).toFixed(2)} overseas` : ""}
                        </span>
                    </p>
                </>
            )}
        </div>
    );
}
