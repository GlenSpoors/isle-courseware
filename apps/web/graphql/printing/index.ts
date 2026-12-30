import { GraphQLNonNull, GraphQLString } from "graphql";
import { GraphQLJSONObject } from "graphql-type-json";
import GQLContext from "@/models/GQLContext";
import PrintPartnerModel from "@models/PrintPartner";
import SupplyModel from "@models/Supply";
import OrderModel from "@models/Order";
import CourseModel from "@models/Course";
import UserModel from "@models/User";
import InvoiceModel from "@models/Invoice";
import { checkIfAuthenticated } from "@/lib/graphql";
import { checkPermission } from "@courselit/utils";
import constants from "@/config/constants";

const { permissions } = constants;
const assertManager = (ctx: GQLContext) => {
    checkIfAuthenticated(ctx);
    if (!checkPermission(ctx.user.permissions, [permissions.manageSettings])) {
        throw new Error("You are not allowed to do this");
    }
};

const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const num = (v: unknown, min = 0): number | undefined => {
    if (v === "" || v === null || v === undefined) return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, n) : undefined;
};

// ---- print partners

async function getPrintPartners(ctx: GQLContext) {
    assertManager(ctx);
    const partners: any[] = await (PrintPartnerModel as any).find({ domain: ctx.subdomain._id, archived: { $ne: true } }).sort({ name: 1 });
    return {
        partners: partners.map((p) => ({
            partnerId: p.partnerId,
            name: p.name,
            prints: p.prints || [],
            contactName: p.contactName || "",
            email: p.email || "",
            phone: p.phone || "",
            website: p.website || "",
            address: p.address || "",
            turnaroundDays: p.turnaroundDays ?? null,
            minimumRun: p.minimumRun ?? null,
            priceNotes: p.priceNotes || "",
            postsOrders: !!p.postsOrders,
            notes: p.notes || "",
        })),
    };
}

/** Adds or changes a partner. `json` is the form: { partnerId?, name, prints, contactName, email, phone, website, address, turnaroundDays, minimumRun, priceNotes, postsOrders, notes }. */
async function savePrintPartner(ctx: GQLContext, json: string) {
    assertManager(ctx);
    const f = JSON.parse(json);
    const name = text(f.name, 100);
    if (!name) throw new Error("Give the partner a name");
    const website = text(f.website, 300);
    if (website && !/^https?:\/\//i.test(website)) throw new Error("The website must start with http:// or https://");
    const email = text(f.email, 200);
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("That email address does not look right");
    const prints = (Array.isArray(f.prints) ? f.prints : String(f.prints ?? "").split(","))
        .map((x: unknown) => text(x, 60))
        .filter(Boolean)
        .slice(0, 20);
    const data = {
        name,
        prints,
        contactName: text(f.contactName, 100),
        email,
        phone: text(f.phone, 50),
        website,
        address: text(f.address, 300),
        turnaroundDays: num(f.turnaroundDays),
        minimumRun: num(f.minimumRun),
        priceNotes: text(f.priceNotes, 1000),
        postsOrders: f.postsOrders === true,
        notes: text(f.notes, 2000),
    };
    if (f.partnerId) {
        const found = await (PrintPartnerModel as any).findOneAndUpdate({ domain: ctx.subdomain._id, partnerId: String(f.partnerId) }, { $set: data }, { returnDocument: "after" });
        if (!found) throw new Error("Partner not found");
        return { partnerId: found.partnerId };
    }
    const created = await (PrintPartnerModel as any).create({ domain: ctx.subdomain._id, ...data });
    return { partnerId: created.partnerId };
}

/** Partners are archived, not deleted, so products and old job sheets that name them still make sense. */
async function archivePrintPartner(ctx: GQLContext, partnerId: string) {
    assertManager(ctx);
    await (PrintPartnerModel as any).updateOne({ domain: ctx.subdomain._id, partnerId }, { $set: { archived: true } });
    return { partnerId, archived: true };
}

// ---- supplies

async function getSupplies(ctx: GQLContext) {
    assertManager(ctx);
    const supplies: any[] = await (SupplyModel as any).find({ domain: ctx.subdomain._id }).sort({ name: 1 });
    return {
        supplies: supplies.map((s) => ({
            supplyId: s.supplyId,
            name: s.name,
            inStock: s.inStock ?? 0,
            reorderAt: s.reorderAt ?? 0,
            unit: s.unit || "",
            supplier: s.supplier || "",
            notes: s.notes || "",
            // time to reorder: a reorder level is set and the stock has fallen to it
            low: (s.reorderAt ?? 0) > 0 && (s.inStock ?? 0) <= (s.reorderAt ?? 0),
        })),
    };
}

async function saveSupply(ctx: GQLContext, json: string) {
    assertManager(ctx);
    const f = JSON.parse(json);
    const name = text(f.name, 100);
    if (!name) throw new Error("Give the supply a name");
    const data = {
        name,
        inStock: Math.floor(num(f.inStock) ?? 0),
        reorderAt: Math.floor(num(f.reorderAt) ?? 0),
        unit: text(f.unit, 30),
        supplier: text(f.supplier, 300),
        notes: text(f.notes, 1000),
    };
    if (f.supplyId) {
        // Restocked above the reorder level: the next fall below it should send the reminder again.
        const restocked = data.reorderAt <= 0 || data.inStock > data.reorderAt;
        const found = await (SupplyModel as any).findOneAndUpdate(
            { domain: ctx.subdomain._id, supplyId: String(f.supplyId) },
            restocked ? { $set: data, $unset: { lowNotified: 1 } } : { $set: data },
            { returnDocument: "after" },
        );
        if (!found) throw new Error("Supply not found");
        return { supplyId: found.supplyId };
    }
    const created = await (SupplyModel as any).create({ domain: ctx.subdomain._id, ...data });
    return { supplyId: created.supplyId };
}

async function deleteSupply(ctx: GQLContext, supplyId: string) {
    assertManager(ctx);
    await (SupplyModel as any).deleteOne({ domain: ctx.subdomain._id, supplyId });
    return { supplyId, deleted: true };
}

// ---- job sheets and print status

/** What the printer needs for one order. The buyer's address is only included when the partner posts orders for us. */
async function getJobSheet(ctx: GQLContext, orderId: string) {
    assertManager(ctx);
    const order: any = await (OrderModel as any).findOne({ domain: ctx.subdomain._id, orderId });
    if (!order) throw new Error("Order not found");
    const course: any = await (CourseModel as any).findOne({ domain: ctx.subdomain._id, courseId: order.courseId });
    const physical = course?.details?.physical ?? {};
    const partner: any = physical.partnerId ? await (PrintPartnerModel as any).findOne({ domain: ctx.subdomain._id, partnerId: physical.partnerId }) : null;
    const buyer: any = await (UserModel as any).findOne({ domain: ctx.subdomain._id, userId: order.userId });
    const invoice: any = await (InvoiceModel as any).findOne({ domain: ctx.subdomain._id, invoiceId: order.invoiceId });
    const posts = !!partner?.postsOrders;
    return {
        orderId: order.orderId,
        orderDate: order.createdAt,
        invoiceNumber: invoice?.number && invoice.number !== "issuing" ? invoice.number : "",
        item: course?.title || "",
        quantity: order.quantity || 1,
        spec: physical.spec || "",
        printFile: physical.printFile || "",
        makingTime: physical.makingTime || "",
        customOptions: (order.customOptions ?? []).map((o: any) => ({ label: String(o.label), value: String(o.value) })),
        partner: partner
            ? { name: partner.name, contactName: partner.contactName || "", email: partner.email || "", phone: partner.phone || "", website: partner.website || "", postsOrders: posts, turnaroundDays: partner.turnaroundDays ?? null }
            : null,
        printStatus: order.printStatus || "",
        // Only when the printer posts it for us does the printer need the buyer's name and address.
        deliverTo: posts ? { name: buyer?.name || buyer?.email || "", ...(order.shipTo || {}) } : null,
        returnToUs: !posts,
        notes: order.notes || "",
    };
}

/** Tracks an order at the printer: "" (not sent), sent, printed or posted. */
async function setPrintStatus(ctx: GQLContext, orderId: string, status: string) {
    assertManager(ctx);
    if (!["", "sent", "printed", "posted"].includes(status)) throw new Error("Unknown print status");
    const done = await (OrderModel as any).updateOne({ domain: ctx.subdomain._id, orderId }, { $set: { printStatus: status } });
    if (!done.matchedCount) throw new Error("Order not found");
    return { orderId, printStatus: status };
}

export default {
    queries: {
        getPrintPartners: { type: GraphQLJSONObject, resolve: (_: any, __: any, ctx: GQLContext) => getPrintPartners(ctx) },
        getSupplies: { type: GraphQLJSONObject, resolve: (_: any, __: any, ctx: GQLContext) => getSupplies(ctx) },
        getJobSheet: {
            type: GraphQLJSONObject,
            args: { orderId: { type: new GraphQLNonNull(GraphQLString) } },
            resolve: (_: any, { orderId }: any, ctx: GQLContext) => getJobSheet(ctx, orderId),
        },
    },
    mutations: {
        savePrintPartner: {
            type: GraphQLJSONObject,
            args: { partner: { type: new GraphQLNonNull(GraphQLString) } },
            resolve: (_: any, { partner }: any, ctx: GQLContext) => savePrintPartner(ctx, partner),
        },
        archivePrintPartner: {
            type: GraphQLJSONObject,
            args: { partnerId: { type: new GraphQLNonNull(GraphQLString) } },
            resolve: (_: any, { partnerId }: any, ctx: GQLContext) => archivePrintPartner(ctx, partnerId),
        },
        saveSupply: {
            type: GraphQLJSONObject,
            args: { supply: { type: new GraphQLNonNull(GraphQLString) } },
            resolve: (_: any, { supply }: any, ctx: GQLContext) => saveSupply(ctx, supply),
        },
        deleteSupply: {
            type: GraphQLJSONObject,
            args: { supplyId: { type: new GraphQLNonNull(GraphQLString) } },
            resolve: (_: any, { supplyId }: any, ctx: GQLContext) => deleteSupply(ctx, supplyId),
        },
        setPrintStatus: {
            type: GraphQLJSONObject,
            args: { orderId: { type: new GraphQLNonNull(GraphQLString) }, status: { type: new GraphQLNonNull(GraphQLString) } },
            resolve: (_: any, { orderId, status }: any, ctx: GQLContext) => setPrintStatus(ctx, orderId, status),
        },
    },
};
