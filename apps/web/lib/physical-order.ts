import type Stripe from "stripe";
import type { InternalCourse } from "@models/Course";
import type { InvoiceItem } from "@models/Invoice";
import type { InternalOrder } from "@models/Order";
import mongoose from "mongoose";
import CourseModel from "@models/Course";
import InvoiceModel from "@models/Invoice";
import MembershipModel from "@models/Membership";
import OrderModel from "@models/Order";
import DomainModel from "@models/Domain";
import UserModel from "@models/User";
import { addMailJob } from "@/services/queue";
import {
    brandedEmail,
    countryOf,
    escapeHtml,
    getEmailFrom,
} from "@courselit/utils";
import { error } from "@/services/logger";
import { choiceOptions } from "@/lib/product-variants";

/** A paid checkout. Newer Stripe versions put the delivery address under collected_information. */
type PaidSession = Stripe.Checkout.Session & {
    collected_information?: { shipping_details?: Stripe.Checkout.Session.ShippingDetails | null } | null;
    shipping?: Stripe.Checkout.Session.ShippingDetails | null;
};

/** Takes what was bought off the stock: from each combination if stock is counted that way, else from the item's total. */
async function takeStock(domain: mongoose.Types.ObjectId, courseId: string, items: InvoiceItem[] | undefined) {
    const course = await CourseModel.findOne({ domain, courseId });
    const physical = course?.details?.physical;
    if (!physical) return;
    const bought = items?.length ? items : [{ answers: [], quantity: 1 }];
    if (physical.variants?.length) {
        const picks = choiceOptions(physical.options);
        for (const line of bought) {
            const values = picks.map((x) => String(line.answers?.[x.index] ?? ""));
            const at = physical.variants.findIndex((v) => v.values.length === values.length && v.values.every((x, i) => x === values[i]));
            if (at < 0 || physical.variants[at].stock === null) continue;
            const field = `details.physical.variants.${at}.stock`;
            const done = await CourseModel.updateOne({ domain, courseId, [field]: { $gte: line.quantity } }, { $inc: { [field]: -line.quantity } });
            if (!done.modifiedCount) await CourseModel.updateOne({ domain, courseId }, { $set: { [field]: 0 } });
        }
        return;
    }
    if (physical.stock === null || physical.stock === undefined) return;
    const total = bought.reduce((n, l) => n + (l.quantity || 1), 0);
    const field = "details.physical.stock";
    const done = await CourseModel.updateOne({ domain, courseId, [field]: { $gte: total } }, { $inc: { [field]: -total } });
    if (!done.modifiedCount) await CourseModel.updateOne({ domain, courseId }, { $set: { [field]: 0 } });
}

/**
 * Records the order for one paid physical purchase (delivery address from the Stripe checkout) and takes it off the
 * stock. Returns what the emails need, or null if there was nothing to do (already recorded).
 */
export async function createOrder(
    domainId: mongoose.Types.ObjectId,
    invoiceId: string,
    session: PaidSession,
    how: { shippingPaid: number; underpaid: (country: string) => boolean; cartId?: string },
) {
    const invoice = await InvoiceModel.findOne({ domain: domainId, invoiceId });
    if (!invoice) return null;
    if (await OrderModel.findOne({ invoiceId })) return null;
    const membership = await MembershipModel.findOne({ domain: domainId, membershipId: invoice.membershipId });
    if (!membership) return null;
    // Newer Stripe versions put the address under collected_information.
    const shipping = session.shipping_details || session.collected_information?.shipping_details || session.shipping;
    const address: Partial<Stripe.Address> = shipping?.address || {};
    const country = String(address.country || "");
    const order = await OrderModel.create({
        checkShipping: country !== "" && how.underpaid(country),
        domain: domainId,
        invoiceId,
        courseId: membership.entityId,
        userId: membership.userId,
        shippingPaid: how.shippingPaid,
        ...(how.cartId ? { cartId: how.cartId } : {}),
        ...(invoice.customOptions?.length ? { customOptions: invoice.customOptions } : {}),
        ...(invoice.items?.length ? { items: invoice.items, quantity: invoice.items.reduce((n, l) => n + l.quantity, 0) } : {}),
        shipTo: {
            name: shipping?.name || "",
            line1: address.line1 || "",
            line2: address.line2 || "",
            city: address.city || "",
            state: address.state || "",
            postalCode: address.postal_code || "",
            country,
        },
    });
    // Off the stock (only where stock is being counted; never below nothing).
    await takeStock(domainId, membership.entityId, invoice.items);
    const course = await CourseModel.findOne({ domain: domainId, courseId: membership.entityId });
    return { order, course };
}

/** Tells the owner there is something to pack, and sends the buyer a confirmation of what they chose. */
export async function sendOrderEmails(domainId: mongoose.Types.ObjectId, userId: string, made: { order: InternalOrder; course: InternalCourse | null }[]) {
    if (!made.length) return;
    const domain = await DomainModel.findById(domainId);
    const to = domain?.settings?.businessEmail || domain?.email;
    const a = made[0].order.shipTo;
    const addressHtml = (a ? [a.name, a.line1, a.line2, `${a.city} ${a.state} ${a.postalCode}`, a.country] : [])
        .map((x) => (x || "").trim())
        .filter(Boolean)
        .map(escapeHtml)
        .join("<br>");
    const titles = made.map((m) => m.course?.title || "item");
    const subject = titles.length > 1 ? `${titles[0]} and ${titles.length - 1} more` : titles[0];
    const choicesHtml = (order: InternalOrder, heading: string) =>
        order.customOptions?.length
            ? `<p style="margin:10px 0 0"><strong>${heading}</strong><br>${order.customOptions.map((o) => `${escapeHtml(o.label)}: ${escapeHtml(o.value)}`).join("<br>")}</p>`
            : "";
    const itemsHtml = (heading: string) =>
        made
            .map((m) => `${made.length > 1 ? `<p style="margin:14px 0 0"><strong>${escapeHtml(m.course?.title || "item")}</strong></p>` : ""}${choicesHtml(m.order, heading)}`)
            .join("");
    const from = getEmailFrom({ name: domain?.settings?.title || domain?.name || "", email: process.env.EMAIL_FROM || "" });
    // The buyer's copy: nothing about who prints it.
    const buyer = await UserModel.findOne({ domain: domainId, userId });
    if (buyer?.email) {
        const times = Array.from(new Set(made.map((m) => m.course?.details?.physical?.makingTime).filter(Boolean))) as string[];
        await addMailJob({
            to: [buyer.email],
            subject: `Your order: ${subject}`,
            body: brandedEmail({
                siteTitle: domain?.settings?.title || "",
                bodyHtml: `<p style="margin:0 0 10px">Thank you. We have your order for <strong>${titles.map(escapeHtml).join(", ")}</strong>.</p>${itemsHtml("You chose:")}<p style="margin:10px 0 0"><strong>Posting to:</strong><br>${addressHtml}</p>${times.map((t) => `<p style="margin:10px 0 0">${escapeHtml(t)}</p>`).join("")}<p style="margin:10px 0 0">We will email you again when it is sent. Your tax invoice or receipt comes separately.</p><p style="margin:10px 0 0;color:#6c645a">If anything here is wrong, reply to this email as soon as you can.</p>`,
            }),
            from,
        });
    }
    if (to) {
        await addMailJob({
            to: [to],
            subject: `New order to pack: ${subject}`,
            body: brandedEmail({
                siteTitle: domain.settings?.title || "",
                bodyHtml: `<p style="margin:0 0 10px">A paid order is waiting to be packed.</p><p style="margin:0 0 10px"><strong>${titles.map(escapeHtml).join(", ")}</strong></p><p style="margin:0">${addressHtml}</p>${itemsHtml("The buyer chose:")}<p style="margin:10px 0 0;color:#6c645a">Open Orders in the dashboard to mark it packed and sent.</p>`,
            }),
            from,
        });
    }
}

/**
 * A paid Stripe checkout for a single physical item: records the order, puts the postage into the invoice (so the tax
 * invoice adds up) and sends the emails. Safe to repeat.
 */
export async function recordPhysicalOrder(
    domainId: mongoose.Types.ObjectId,
    invoiceId: string,
    session: PaidSession,
) {
    try {
        if (session?.metadata?.physical !== "1") return;
        const invoice = await InvoiceModel.findOne({ domain: domainId, invoiceId });
        if (!invoice || (await OrderModel.findOne({ invoiceId }))) return;
        const membership = await MembershipModel.findOne({ domain: domainId, membershipId: invoice.membershipId });
        if (!membership) return;
        const shippingPaid = Math.round(Number(session?.total_details?.amount_shipping || 0)) / 100;
        const total = Number(session.amount_total) / 100;
        if (Number.isFinite(total) && total > 0) {
            // The invoice was made with the item's price only; the real amount includes the postage.
            await InvoiceModel.updateOne({ _id: invoice._id }, { $set: { amount: total, shippingAmount: shippingPaid } });
        }
        const course = await CourseModel.findOne({ domain: domainId, courseId: membership.entityId });
        const worldRate = course?.details?.physical?.shipWorld;
        const site = await DomainModel.findById(domainId);
        const home = countryOf(site?.settings).code;
        const made = await createOrder(domainId, invoiceId, session, {
            shippingPaid,
            underpaid: (country) => country !== home && typeof worldRate === "number" && shippingPaid < worldRate,
        });
        if (made) await sendOrderEmails(domainId, membership.userId, [made]);
    } catch (e: any) {
        error(`Could not record a physical order: ${e.message}`, { invoiceId });
    }
}
