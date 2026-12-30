import mongoose from "mongoose";

/**
 * Someone asked for their account to be deleted (My profile → Leaving; app/api/account/leave). It waits on the Users page.
 * Once they are removed, only the dates stay (lib/forget-person.ts).
 */
export interface Leaving {
    domain: mongoose.Types.ObjectId;
    userId: string;
    name: string;
    email: string;
    note: string;
    status: "waiting" | "done" | "declined";
    decidedAt?: Date;
    createdAt?: Date;
}
const LeavingSchema = new mongoose.Schema<Leaving>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        userId: { type: String, default: "" },
        name: { type: String, default: "" },
        email: { type: String, default: "" },
        note: { type: String, default: "" },
        status: { type: String, enum: ["waiting", "done", "declined"], default: "waiting" },
        decidedAt: { type: Date },
    },
    { timestamps: true },
);
LeavingSchema.index({ domain: 1, status: 1 });

export default (mongoose.models.Leaving as mongoose.Model<Leaving>) || mongoose.model<Leaving>("Leaving", LeavingSchema);
