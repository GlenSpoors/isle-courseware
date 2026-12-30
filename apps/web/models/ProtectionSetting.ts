import mongoose, { Model } from "mongoose";

/** The owner's choices on the Records page (lib/protection.ts). Everything is off until switched on there. */
export interface ProtectionSetting {
    domain: mongoose.Types.ObjectId;
    askTerms: boolean;
    // The words beside the tick box; empty means the usual ones.
    tickWording?: string;
    recordAccess: boolean;
    // Access records older than this are deleted; 0 keeps them all.
    keepMonths: number;
    // Give each person their own copy of files and words, made by the file finisher (lib/copies).
    markCopies: boolean;
}

const ProtectionSettingSchema = new mongoose.Schema<ProtectionSetting>(
    {
        domain: {
            type: mongoose.Schema.Types.ObjectId,
            required: true,
            unique: true,
        },
        askTerms: { type: Boolean, default: false },
        tickWording: { type: String },
        recordAccess: { type: Boolean, default: false },
        keepMonths: { type: Number, default: 0 },
        markCopies: { type: Boolean, default: false },
    },
    { timestamps: true },
);

export default (mongoose.models.ProtectionSetting as
    | Model<ProtectionSetting>
    | undefined) ||
    mongoose.model<ProtectionSetting>(
        "ProtectionSetting",
        ProtectionSettingSchema,
    );
