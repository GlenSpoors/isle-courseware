import { formatMoney, roundMoney } from "@courselit/utils";
/**
 * Parcels: the parts that need no database, shared by the Orders page (the email it suggests) and the server.
 */

export const PAY_LINK = "[payment link]";
export const MAX_PARCELS = 20;
export const MAX_PARCEL_ORDERS = 20;


/** Two addresses are the same when name, street, town, postcode and country match, ignoring case, spaces and punctuation. */
export function addressKey(a: Record<string, any> | null | undefined): string {
    const v = (k: string) =>
        String((a || {})[k] || "")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "");
    const key = ["name", "line1", "line2", "city", "postalCode", "country"].map(v).join("|");
    return key.replace(/\|/g, "") ? key : "";
}

/** What posting costs against what was paid: more than 0 = extra to ask for, less than 0 = can be refunded. */
export function postageDifference(postage: number, paid: number) {
    return roundMoney((Number(postage) || 0) - (Number(paid) || 0));
}

/**
 * Splits a postage refund over the payments that carried postage: the one with the most postage first, never more
 * than the postage on a payment nor what is left of it.
 */
export function splitRefund(
    amount: number,
    payments: { invoiceId: string; postage: number; refundable: number }[],
): { invoiceId: string; amount: number }[] {
    let left = roundMoney(amount);
    const out: { invoiceId: string; amount: number }[] = [];
    for (const p of [...payments].sort((a, b) => b.postage - a.postage)) {
        if (left <= 0) break;
        const take = roundMoney(Math.min(left, p.postage, p.refundable));
        if (take > 0) {
            out.push({ invoiceId: p.invoiceId, amount: take });
            left = roundMoney(left - take);
        }
    }
    return left > 0.004 ? [] : out;
}

/** The email the Orders page suggests (the owner can change every word before it is sent). */
export function parcelMessage(o: {
    // The site's currency, as in Settings (aud, usd…).
    currency: string;
    name: string;
    items: string[];
    parcels: number;
    postage: number;
    paid: number;
    action: "none" | "refund" | "ask";
    site: string;
}): { subject: string; message: string } {
    const many = o.items.length > 1;
    const list =
        o.items.length > 2
            ? `${o.items.slice(0, -1).join(", ")} and ${o.items[o.items.length - 1]}`
            : o.items.join(" and ");
    const diff = postageDifference(o.postage, o.paid);
    const n = o.parcels;
    const packing = many
        ? n === 1
            ? `Your orders (${list}) are all going to the same address, so we have packed them together into one parcel.`
            : `Your orders (${list}) are all going to the same address, so we are posting them together, in ${n} parcels.`
        : n === 1
          ? `Your order (${list}) is going in one parcel.`
          : `Your order (${list}) is too big to go in one parcel, so it is going in ${n} parcels.`;
    const amount = (n: number) => formatMoney(n, o.currency);
    let money = "";
    let after = "We will email you again when it is on its way, with the tracking details.";
    if (o.action === "refund" && diff < 0) {
        money = `Posting it costs ${amount(o.postage)}, less than the ${amount(o.paid)} you paid, so we have refunded the difference of ${amount(-diff)} to your card. A credit note for it follows in a separate email.`;
    } else if (o.action === "ask" && diff > 0) {
        money = `Posting it costs ${amount(o.postage)} and ${amount(o.paid)} was paid at checkout, so ${amount(diff)} more postage is needed. You can pay it here:\n\n${PAY_LINK}`;
        after = "We will send it as soon as the extra postage is paid. If you would rather not pay it, reply to this email and we will sort something out with you.";
    } else if (diff > 0) {
        money = "There is nothing more to pay: we are covering the extra postage.";
    }
    const subject = many
        ? n === 1
            ? "Your orders are going in one parcel"
            : `Your orders are going in ${n} parcels`
        : n === 1
          ? "Your order is going in one parcel"
          : `Your order is going in ${n} parcels`;
    const message = [`Hello ${o.name || "there"},`, packing, money, after, o.site].filter(Boolean).join("\n\n");
    return { subject: o.action === "ask" && diff > 0 ? `${subject}: extra postage` : subject, message };
}

/** The owner's plain-text email as HTML: paragraphs, with the payment link as a button where [payment link] stands. */
export function parcelMessageHtml(text: string, payUrl: string, escapeHtml: (s: string) => string) {
    const button = payUrl
        ? `<p style="margin:0 0 12px"><a href="${escapeHtml(payUrl)}" style="display:inline-block;background:#000;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">Pay the extra postage</a></p>`
        : "";
    let placed = false;
    const html = String(text || "")
        .replace(/\r\n?/g, "\n")
        .split(/\n{2,}/)
        .map((para) => {
            if (para.includes(PAY_LINK)) {
                placed = true;
                const rest = para.replace(PAY_LINK, "").trim();
                return (rest ? `<p style="margin:0 0 12px">${escapeHtml(rest).replace(/\n/g, "<br>")}</p>` : "") + button;
            }
            return para.trim() ? `<p style="margin:0 0 12px">${escapeHtml(para.trim()).replace(/\n/g, "<br>")}</p>` : "";
        })
        .join("");
    return placed || !button ? html : html + button;
}
