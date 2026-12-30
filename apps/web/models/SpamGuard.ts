import mongoose from "mongoose";

/**
 * The spam guard's records (lib/spam-guard.ts, the dashboard's "Held and blocked" page).
 * A block quietly drops everything from an email address, a domain or an internet address.
 * A held form waits for the owner: Release sends it on as if just sent, Delete drops it. Held forms go after 30 days.
 */
export interface SpamBlock {
    domain: mongoose.Types.ObjectId;
    kind: "email" | "domain" | "ip";
    value: string;
    note?: string;
    hits: number;
    last?: Date;
    createdAt?: Date;
}

export interface HeldForm {
    domain: mongoose.Types.ObjectId;
    form: string;
    email: string;
    ip: string;
    reasons: string[];
    data: Record<string, string>;
    createdAt?: Date;
}

const SpamBlockSchema = new mongoose.Schema<SpamBlock>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        kind: { type: String, enum: ["email", "domain", "ip"], required: true },
        value: { type: String, required: true },
        note: { type: String, default: "" },
        hits: { type: Number, default: 0 },
        last: Date,
    },
    { timestamps: true },
);
SpamBlockSchema.index({ domain: 1, kind: 1, value: 1 }, { unique: true });

const HeldFormSchema = new mongoose.Schema<HeldForm>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        form: { type: String, required: true },
        email: { type: String, default: "" },
        ip: { type: String, default: "" },
        reasons: [String],
        data: { type: mongoose.Schema.Types.Mixed, default: {} },
    },
    { timestamps: true },
);
HeldFormSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 3600 });
HeldFormSchema.index({ domain: 1, createdAt: -1 });

export const SpamBlockModel =
    (mongoose.models.SpamBlock as mongoose.Model<SpamBlock>) || mongoose.model<SpamBlock>("SpamBlock", SpamBlockSchema);
export const HeldFormModel =
    (mongoose.models.HeldForm as mongoose.Model<HeldForm>) || mongoose.model<HeldForm>("HeldForm", HeldFormSchema);
