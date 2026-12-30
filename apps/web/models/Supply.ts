import mongoose from "mongoose";
import { generateUniqueId } from "@courselit/utils";

/** Something used to pack and send physical orders: mailers, labels, certificates of authenticity, tape. */
const SupplySchema = new mongoose.Schema(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        supplyId: { type: String, required: true, unique: true, default: generateUniqueId },
        name: { type: String, required: true },
        inStock: { type: Number, default: 0 },
        // Time to reorder when the stock falls to this number or below.
        reorderAt: { type: Number, default: 0 },
        unit: { type: String },
        // Where to reorder it.
        supplier: { type: String },
        notes: { type: String },
        // Set by the queue when the "time to reorder" email has gone out; cleared when the stock is back above the level.
        lowNotified: { type: Boolean },
    },
    { timestamps: true },
);
SupplySchema.index({ domain: 1 });

export default mongoose.models.Supply || mongoose.model("Supply", SupplySchema);
