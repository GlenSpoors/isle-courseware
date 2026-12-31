/**
 * Options of a physical item (a size, a colour, a dedication): extra prices, stock for each combination of the "pick one"
 * options (a variant: M + Black), and what a buyer's choices cost. Pure functions, used by the server, the checkout page and
 * the editor.
 */
import { roundMoney } from "@courselit/utils";
import type { PhysicalDetails, ProductOption } from "@/lib/product-details";

export interface Variant {
    // One answer per "pick one" option, in the options' order.
    values: string[];
    // Copies of this combination; null = not counted.
    stock: number | null;
}

/** One line as the browser sent it: checked before anything in it is used. */
interface AskedLine {
    options?: unknown[];
    quantity?: unknown;
}

export const MAX_VARIANTS = 100;
export const MAX_LINES = 5;
export const MAX_QUANTITY = 10;


/** "XL (+3.50)" -> { name: "XL", extra: 3.5 }. A choice without a bracket costs nothing extra. */
export function parseChoice(text: string): { name: string; extra: number } {
    const m = /^(.*?)\s*\(\s*\+\s*\$?\s*(\d{1,3}(?:\.\d{1,2})?)\s*\)\s*$/.exec(String(text).trim());
    return m && m[1] ? { name: m[1].trim(), extra: Number(m[2]) } : { name: String(text).trim(), extra: 0 };
}

/** The editor's text for a list of choices, with their extra prices in brackets. */
export const choicesText = (option: { choices?: string[]; extras?: number[] }) =>
    (option.choices ?? []).map((c, i) => (option.extras?.[i] ? `${c} (+${option.extras[i]})` : c)).join(", ");

export const choiceOptions = (options: ProductOption[] | undefined) =>
    (options ?? []).map((o, index) => ({ option: o, index })).filter((x) => x.option.kind === "choice" && Array.isArray(x.option.choices));

/** Every combination of the "pick one" options, in order (empty if there are none, or too many to list). */
export function allCombinations(options: ProductOption[] | undefined): string[][] {
    const lists = choiceOptions(options).map((x) => x.option.choices as string[]);
    if (!lists.length || lists.reduce((n, l) => n * l.length, 1) > MAX_VARIANTS) return [];
    return lists.reduce<string[][]>((combos, list) => combos.flatMap((c) => list.map((v) => [...c, v])), [[]]);
}

const sameValues = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** The stock entry for one line's answers (one per option), or undefined if stock is not counted by combination. */
export function variantFor(physical: Pick<PhysicalDetails, "options" | "variants">, answers: string[]): Variant | undefined {
    if (!physical.variants?.length) return undefined;
    const values = choiceOptions(physical.options).map((x) => String(answers[x.index] ?? ""));
    return physical.variants.find((v) => sameValues(v.values, values));
}

/** What the choices add to the item's price (for one copy). */
export function extraFor(options: ProductOption[] | undefined, answers: string[]): number {
    return roundMoney(
        (options ?? []).reduce((sum, o, i) => {
            const a = String(answers[i] ?? "").trim();
            if (!a) return sum;
            if (o.kind === "choice") return sum + (o.extras?.[(o.choices ?? []).indexOf(a)] ?? 0);
            if (o.kind === "yesno") return sum + (a === "Yes" ? (o.extra ?? 0) : 0);
            return sum + (o.extra ?? 0);
        }, 0),
    );
}

/** True when nothing can be bought: counted stock, all of it gone. */
export function soldOut(physical: Pick<PhysicalDetails, "stock" | "variants">): boolean {
    if (physical.variants?.length) return physical.variants.every((v) => v.stock !== null && v.stock <= 0);
    return physical.stock !== null && physical.stock !== undefined && physical.stock <= 0;
}

/**
 * Whether a choice can still be bought, given what is already picked in the other "pick one" options.
 * Used to grey out sold-out sizes and colours at checkout.
 */
export function choiceAvailable(physical: Pick<PhysicalDetails, "options" | "variants">, answers: string[], optionIndex: number, choice: string): boolean {
    if (!physical.variants?.length) return true;
    const picks = choiceOptions(physical.options);
    const at = picks.findIndex((x) => x.index === optionIndex);
    if (at < 0) return true;
    return physical.variants.some(
        (v) => (v.stock === null || v.stock > 0) && v.values[at] === choice && picks.every((x, k) => k === at || !answers[x.index] || v.values[k] === answers[x.index]),
    );
}

export interface OrderLine {
    // One answer per option, in order ("" where not answered).
    answers: string[];
    chosen: { label: string; value: string }[];
    quantity: number;
    // Price of one copy, extras included.
    unitPrice: number;
}

/**
 * Checks what the buyer asked for against the item's options and stock and works out the price. `items` is one entry per
 * line: its answers and how many. Throws a plain message the buyer can act on.
 */
export function orderLines(
    physical: Pick<PhysicalDetails, "options" | "variants" | "stock">,
    basePrice: number,
    items: unknown,
): OrderLine[] {
    const asked = Array.isArray(items) && items.length ? items : [{}];
    if (asked.length > MAX_LINES) throw new Error(`At most ${MAX_LINES} different combinations in one order.`);
    const options = physical.options ?? [];
    const lines: OrderLine[] = asked.map((raw: AskedLine) => {
        const quantity = raw?.quantity === undefined ? 1 : Number(raw.quantity);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) throw new Error(`Choose a quantity from 1 to ${MAX_QUANTITY}.`);
        const given = Array.isArray(raw?.options) ? raw.options : [];
        const chosen: { label: string; value: string }[] = [];
        const answers = options.map((option, i) => {
            let value = String(given[i] ?? "").trim().slice(0, 200);
            if (option.kind === "yesno" && !["Yes", "No"].includes(value)) value = "";
            if (option.kind === "choice" && !(option.choices ?? []).includes(value)) value = "";
            // Stock is counted by combination, so every "pick one" must be answered.
            const needed = option.required || (option.kind === "choice" && !!physical.variants?.length);
            if (!value && needed) throw new Error(`Please fill in: ${option.label}`);
            if (value) chosen.push({ label: option.label, value });
            return value;
        });
        return { answers, chosen, quantity, unitPrice: roundMoney(basePrice + extraFor(options, answers)) };
    });

    // Stock: add up lines that want the same thing.
    const total = lines.reduce((n, l) => n + l.quantity, 0);
    if (physical.variants?.length) {
        const wanted = new Map<Variant, number>();
        for (const line of lines) {
            const variant = variantFor(physical, line.answers);
            const name = line.chosen.map((c) => c.value).join(", ");
            if (!variant) throw new Error(`Sorry, ${name} is not available.`);
            wanted.set(variant, (wanted.get(variant) ?? 0) + line.quantity);
        }
        for (const [variant, n] of Array.from(wanted)) {
            if (variant.stock !== null && n > variant.stock) {
                throw new Error(variant.stock <= 0 ? `Sorry, ${variant.values.join(", ")} is sold out.` : `Sorry, only ${variant.stock} of ${variant.values.join(", ")} left.`);
            }
        }
    } else if (physical.stock !== null && physical.stock !== undefined && total > physical.stock) {
        throw new Error(physical.stock <= 0 ? "Sorry, this item is sold out." : `Sorry, only ${physical.stock} left.`);
    }
    return lines;
}

export const linesTotal = (lines: Pick<OrderLine, "unitPrice" | "quantity">[]) => roundMoney(lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0));

/** "M, Black · Dedication: To Sam" for one line (answers to "pick one" questions are shown without their question). */
export const describeLine = (line: Pick<OrderLine, "chosen">) => line.chosen.map((c) => `${c.label}: ${c.value}`).join("; ");

/** The readable list kept on the order (shown on the Orders page, the job sheet and emails). */
export function linesAsAnswers(lines: OrderLine[]): { label: string; value: string }[] {
    if (lines.length === 1 && lines[0].quantity === 1) return lines[0].chosen;
    return lines.map((l, i) => ({ label: `${l.quantity} ×${lines.length > 1 ? ` (item ${i + 1})` : ""}`, value: describeLine(l) || "as listed" }));
}
