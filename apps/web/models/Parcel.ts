import mongoose from "mongoose";
import { generateUniqueId } from "@courselit/utils";

/**
 * How one buyer's orders to one address are posted: several orders combined into one parcel, or one order split into
 * several parcels (or both). The orders point here with their parcelId. When the postage it costs differs from what was
 * paid, the owner chose what happens: the difference refunded, or the buyer asked to pay the extra by a link.
 */
const ParcelSchema = new mongoose.Schema(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        parcelId: { type: String, required: true, unique: true, default: generateUniqueId },
        userId: { type: String, required: true },
        orderIds: { type: [String], default: [] },
        // How many parcels the orders go in, and what posting them costs in all.
        parcels: { type: Number, default: 1 },
        postage: { type: Number, default: 0 },
        // Postage the buyer had paid on these orders when this was set.
        paid: { type: Number, default: 0 },
        // none (nothing to settle, or the shop covers it / keeps it), refund (the difference went back to the card), ask (extra postage asked for).
        action: { type: String, enum: ["none", "refund", "ask"], default: "none" },
        // The extra postage asked for: asked -> paid, or cancelled.
        extra: {
            amount: { type: Number },
            status: { type: String, enum: ["asked", "paid", "cancelled"] },
            token: { type: String },
            askedAt: { type: Date },
            paidAt: { type: Date },
            invoiceId: { type: String },
        },
        // Refunds made: [{ invoiceId, amount }].
        refunds: { type: [mongoose.Schema.Types.Mixed], default: undefined },
        refunded: { type: Number, default: 0 },
        // The email the buyer was sent, as sent.
        subject: { type: String },
        message: { type: String },
        emailedAt: { type: Date },
    },
    { timestamps: true },
);

export default mongoose.models.Parcel || mongoose.model("Parcel", ParcelSchema);
