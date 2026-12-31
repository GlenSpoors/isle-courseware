import mongoose, { Model } from "mongoose";
import { generateUniqueId } from "@courselit/utils";
import type { InvoiceItem } from "./Invoice";

/** Where a parcel goes, as Stripe collected it. */
export interface ShippingAddress {
    name: string;
    line1: string;
    line2: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
}

export interface InternalOrder {
    domain: mongoose.Types.ObjectId;
    orderId: string;
    invoiceId: string;
    courseId: string;
    userId: string;
    status: "to-pack" | "packed" | "sent" | "cancelled";
    shipTo?: ShippingAddress;
    shippingPaid: number;
    checkShipping: boolean;
    printStatus: "" | "sent" | "printed" | "posted";
    customOptions?: { label: string; value: string }[];
    quantity: number;
    items?: InvoiceItem[];
    cartId?: string;
    parcelId?: string;
    carrier?: string;
    trackingNumber?: string;
    notes?: string;
    sentAt?: Date;
    createdAt: Date;
    updatedAt: Date;
}

/** A paid order for a physical item: who to send it to, and where it is up to. */
const OrderSchema = new mongoose.Schema<InternalOrder>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        orderId: { type: String, required: true, unique: true, default: generateUniqueId },
        invoiceId: { type: String, required: true, unique: true },
        courseId: { type: String, required: true },
        userId: { type: String, required: true },
        // to-pack -> packed -> sent, or cancelled (refunded).
        status: { type: String, enum: ["to-pack", "packed", "sent", "cancelled"], default: "to-pack" },
        shipTo: { type: mongoose.Schema.Types.Mixed },
        shippingPaid: { type: Number, default: 0 },
        // Set when the address is overseas but only the postage within the business's own country was paid, so it needs a look.
        checkShipping: { type: Boolean, default: false },
        // At the printer: "" (not sent), sent, printed or posted (by the printer, when the partner posts for us).
        printStatus: { type: String, enum: ["", "sent", "printed", "posted"], default: "" },
        // What the buyer chose at checkout: [{ label, value }].
        customOptions: { type: [mongoose.Schema.Types.Mixed], default: undefined },
        // How many copies in all, and each combination bought.
        quantity: { type: Number, default: 1 },
        items: { type: [mongoose.Schema.Types.Mixed], default: undefined },
        // Bought together with other items in one cart.
        cartId: { type: String },
        // Posted with other orders, or in several parcels: models/Parcel.ts.
        parcelId: { type: String },
        carrier: { type: String },
        trackingNumber: { type: String },
        notes: { type: String },
        sentAt: { type: Date },
    },
    { timestamps: true },
);

const OrderModel =
    (mongoose.models.Order as Model<InternalOrder> | undefined) ||
    mongoose.model<InternalOrder>("Order", OrderSchema);

export default OrderModel;
