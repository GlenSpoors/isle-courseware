import mongoose from "mongoose";
import { generateUniqueId } from "@courselit/utils";

/** A paid order for a physical item: who to send it to, and where it is up to. */
const OrderSchema = new mongoose.Schema(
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

export default mongoose.models.Order || mongoose.model("Order", OrderSchema);
