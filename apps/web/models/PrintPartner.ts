import mongoose from "mongoose";
import { generateUniqueId } from "@courselit/utils";

/** A business that prints or makes things for us (a giclée studio, a short-run book printer, a disc duplicator, a framer). */
const PrintPartnerSchema = new mongoose.Schema(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        partnerId: { type: String, required: true, unique: true, default: generateUniqueId },
        name: { type: String, required: true },
        // What they print or make, e.g. "giclée art prints", "short-run books", "CD duplication", "framing".
        prints: { type: [String], default: [] },
        contactName: { type: String },
        email: { type: String },
        phone: { type: String },
        website: { type: String },
        address: { type: String },
        // Days from a finished order to the finished work.
        turnaroundDays: { type: Number },
        // The smallest run they take (1 = single copies).
        minimumRun: { type: Number },
        priceNotes: { type: String },
        // Whether they can post orders to our customers for us.
        postsOrders: { type: Boolean, default: false },
        notes: { type: String },
        archived: { type: Boolean, default: false },
    },
    { timestamps: true },
);
PrintPartnerSchema.index({ domain: 1, archived: 1 });

export default mongoose.models.PrintPartner || mongoose.model("PrintPartner", PrintPartnerSchema);
