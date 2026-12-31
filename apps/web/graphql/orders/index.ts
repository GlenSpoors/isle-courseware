import { GraphQLBoolean, GraphQLFloat, GraphQLInt, GraphQLList, GraphQLNonNull, GraphQLString } from "graphql";
import { GraphQLJSONObject } from "graphql-type-json";
import GQLContext from "@/models/GQLContext";
import OrderModel, { type InternalOrder } from "@models/Order";
import PrintPartnerModel from "@models/PrintPartner";
import CourseModel from "@models/Course";
import UserModel from "@models/User";
import InvoiceModel from "@models/Invoice";
import DomainModel from "@models/Domain";
import { assertManager } from "@/lib/graphql";
import {
    brandedEmail,
    escapeHtml,
    getEmailFrom,
} from "@courselit/utils";
import { addMailJob } from "@/services/queue";
import ParcelModel from "@models/Parcel";
import { addressKey } from "@/lib/parcels-core";
import { cancelParcel, planParcel, waiveExtra } from "@/lib/parcels";

async function getOrders(ctx: GQLContext) {
    assertManager(ctx);
    const orders = await OrderModel.find({ domain: ctx.subdomain._id }).sort({ createdAt: -1 }).limit(300);
    const courses = await CourseModel.find({ domain: ctx.subdomain._id, courseId: { $in: orders.map((o) => o.courseId) } });
    const users = await UserModel.find({ domain: ctx.subdomain._id, userId: { $in: orders.map((o) => o.userId) } });
    const invoices = await InvoiceModel.find({ domain: ctx.subdomain._id, invoiceId: { $in: orders.map((o) => o.invoiceId) } });
    const partners = await PrintPartnerModel.find({
        domain: ctx.subdomain._id,
        partnerId: { $in: courses.map((c) => c.details?.physical?.partnerId).filter(Boolean) },
    });
    const pm = new Map(partners.map((p) => [p.partnerId, p]));
    const cm = new Map(courses.map((c) => [c.courseId, c]));
    const um = new Map(users.map((u) => [u.userId, u]));
    const im = new Map(invoices.map((i) => [i.invoiceId, i]));
    const domain = await DomainModel.findById(ctx.subdomain._id);
    const parcels = await ParcelModel.find({ domain: ctx.subdomain._id, parcelId: { $in: orders.flatMap((o) => o.parcelId ?? []) } });
    return {
        cartPostage: domain?.settings?.cartPostage || "highest",
        // Several orders posted together, or one order in several parcels.
        parcels: parcels.map((p) => ({
            parcelId: p.parcelId,
            orderIds: p.orderIds,
            parcels: p.parcels,
            postage: p.postage,
            paid: p.paid,
            action: p.action,
            extra: p.extra?.status ? { amount: p.extra.amount, status: p.extra.status, paidAt: p.extra.paidAt || null } : null,
            refunded: p.refunded || 0,
            subject: p.subject || "",
            emailedAt: p.emailedAt || null,
        })),
        orders: orders.map((o) => ({
            orderId: o.orderId,
            date: o.createdAt,
            status: o.status,
            item: cm.get(o.courseId)?.title || "",
            together: o.cartId ? orders.filter((x) => x.cartId === o.cartId && x.orderId !== o.orderId).map((x) => cm.get(x.courseId)?.title || "item") : [],
            customOptions: (o.customOptions ?? []).map((x) => ({ label: String(x.label), value: String(x.value) })),
            partnerName: pm.get(cm.get(o.courseId)?.details?.physical?.partnerId)?.name || "",
            printStatus: o.printStatus || "",
            buyer: um.get(o.userId)?.email || "",
            buyerName: um.get(o.userId)?.name || "",
            userId: o.userId,
            parcelId: o.parcelId || "",
            // Orders to the same address can be posted together (lib/parcels-core.ts).
            addressKey: addressKey(o.shipTo),
            shipTo: o.shipTo || {},
            shippingPaid: o.shippingPaid || 0,
            checkShipping: !!o.checkShipping,
            invoiceNumber: im.get(o.invoiceId)?.number || "",
            amount: im.get(o.invoiceId)?.amount || 0,
            carrier: o.carrier || "",
            trackingNumber: o.trackingNumber || "",
            notes: o.notes || "",
            sentAt: o.sentAt || null,
        })),
    };
}

/** Moves an order along: packed, or sent (then the buyer is emailed, with the tracking number if there is one). */
async function updateOrder(ctx: GQLContext, orderId: string, status: string, carrier: string, trackingNumber: string, notes: string) {
    assertManager(ctx);
    if (!["to-pack", "packed", "sent", "cancelled"].includes(status)) throw new Error("Unknown status");
    const order = await OrderModel.findOne({ domain: ctx.subdomain._id, orderId });
    if (!order) throw new Error("Order not found");
    // Orders posted together move together: packed or sent as one, with one email.
    const together =
        order.parcelId && status !== "cancelled"
            ? await OrderModel.find({ domain: ctx.subdomain._id, parcelId: order.parcelId, status: { $in: ["to-pack", "packed"] }, orderId: { $ne: orderId } })
            : [];
    const wasSent = order.status === "sent";
    for (const o of [order, ...together]) {
        o.status = status as InternalOrder["status"];
        o.carrier = carrier.slice(0, 60);
        o.trackingNumber = trackingNumber.slice(0, 200);
        if (o === order) o.notes = notes.slice(0, 500);
        if (status === "sent" && !wasSent) o.sentAt = new Date();
        await o.save();
    }
    if (status === "sent" && !wasSent) {
        const buyer = await UserModel.findOne({ domain: ctx.subdomain._id, userId: order.userId });
        const courses = await CourseModel.find({ domain: ctx.subdomain._id, courseId: { $in: [order, ...together].map((o) => o.courseId) } });
        const titles = [order, ...together].map((o) => courses.find((c) => c.courseId === o.courseId)?.title || "your item");
        const parcel = order.parcelId ? await ParcelModel.findOne({ domain: ctx.subdomain._id, parcelId: order.parcelId }) : null;
        if (buyer?.email) {
            const tracking = order.trackingNumber ? `<p style="margin:0 0 10px">Tracking: <strong>${escapeHtml(order.trackingNumber).replace(/\n/g, "<br>")}</strong>${order.carrier ? ` (${escapeHtml(order.carrier)})` : ""}</p>` : "";
            const what = titles.length > 1 ? titles.slice(0, -1).join(", ") + " and " + titles[titles.length - 1] : titles[0];
            const parcels = parcel && parcel.parcels > 1 ? ` in ${parcel.parcels} parcels` : "";
            await addMailJob({
                to: [buyer.email],
                subject: `Your order has been sent: ${titles.length > 1 ? `${titles[0]} and ${titles.length - 1} more` : titles[0]}`,
                body: brandedEmail({
                    siteTitle: ctx.subdomain.settings?.title || ctx.subdomain.name || "",
                    siteUrl: ctx.address,
                    bodyHtml: `<p style="margin:0 0 10px"><strong>${escapeHtml(what)}</strong> ${titles.length > 1 ? "are" : "is"} on ${titles.length > 1 ? "their" : "its"} way to ${escapeHtml(order.shipTo?.name || "you")}${parcels}.</p>${tracking}<p style="margin:0;color:#6c645a">If it does not arrive, or arrives damaged, reply to this email and we will put it right.</p>`,
                }),
                from: getEmailFrom({ name: ctx.subdomain.settings?.title || ctx.subdomain.name, email: process.env.EMAIL_FROM || "" }),
            });
        }
    }
    return { orderId, status, together: together.length };
}

/** How postage is charged when a cart holds several posted items. */
async function setCartPostage(ctx: GQLContext, mode: string) {
    assertManager(ctx);
    if (!["highest", "sum"].includes(mode)) throw new Error("Unknown postage rule");
    await DomainModel.updateOne({ _id: ctx.subdomain._id }, { $set: { "settings.cartPostage": mode } });
    return mode;
}

const PARCEL_ARGS = {
    orderIds: { type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(GraphQLString))) },
    parcels: { type: new GraphQLNonNull(GraphQLInt) },
    postage: { type: new GraphQLNonNull(GraphQLFloat) },
    action: { type: new GraphQLNonNull(GraphQLString) },
    email: { type: GraphQLBoolean },
    subject: { type: GraphQLString },
    message: { type: GraphQLString },
};

export default {
    queries: {
        getOrders: { type: GraphQLJSONObject, resolve: (_: unknown, __: unknown, ctx: GQLContext) => getOrders(ctx) },
    },
    mutations: {
        // Orders to one address posted together and/or in several parcels; the postage difference refunded or asked for.
        planParcel: {
            type: GraphQLString,
            args: PARCEL_ARGS,
            resolve: async (_: unknown, a: any, ctx: GQLContext) => {
                assertManager(ctx);
                return planParcel(ctx.subdomain._id, ctx.address, { orderIds: a.orderIds, parcels: a.parcels, postage: a.postage, action: a.action, email: !!a.email, subject: a.subject || "", message: a.message || "" });
            },
        },
        cancelParcel: {
            type: GraphQLString,
            args: { parcelId: { type: new GraphQLNonNull(GraphQLString) } },
            resolve: async (_: unknown, { parcelId }: { parcelId: string }, ctx: GQLContext) => {
                assertManager(ctx);
                return cancelParcel(ctx.subdomain._id, parcelId);
            },
        },
        waiveExtraPostage: {
            type: GraphQLString,
            args: { parcelId: { type: new GraphQLNonNull(GraphQLString) } },
            resolve: async (_: unknown, { parcelId }: { parcelId: string }, ctx: GQLContext) => {
                assertManager(ctx);
                return waiveExtra(ctx.subdomain._id, parcelId);
            },
        },
        setCartPostage: {
            type: GraphQLString,
            args: { mode: { type: new GraphQLNonNull(GraphQLString) } },
            resolve: (_: unknown, { mode }: { mode: string }, ctx: GQLContext) => setCartPostage(ctx, mode),
        },
        updateOrder: {
            type: GraphQLJSONObject,
            args: {
                orderId: { type: new GraphQLNonNull(GraphQLString) },
                status: { type: new GraphQLNonNull(GraphQLString) },
                carrier: { type: GraphQLString },
                trackingNumber: { type: GraphQLString },
                notes: { type: GraphQLString },
            },
            resolve: (_: unknown, a: any, ctx: GQLContext) => updateOrder(ctx, a.orderId, a.status, a.carrier || "", a.trackingNumber || "", a.notes || ""),
        },
    },
};
