import mongoose, { Model } from "mongoose";

/**
 * Someone ticked the box: who, which wording of the Terms and Privacy pages, when and from where. Sealed day by day
 * (packages/common-logic/src/utils/record-seal.ts lists the fields sealed), so records are only ever added.
 */
export interface TermsAcceptance {
    domain: mongoose.Types.ObjectId;
    userId: string;
    email: string;
    context: "sign-in" | "checkout";
    termsVersion: string;
    privacyVersion: string;
    // The words beside the box that was ticked.
    wording: string;
    // What was being bought (checkout).
    item: string;
    ip: string;
    userAgent: string;
    at: Date;
}

const TermsAcceptanceSchema = new mongoose.Schema<TermsAcceptance>({
    domain: { type: mongoose.Schema.Types.ObjectId, required: true },
    userId: { type: String, required: true },
    email: { type: String, default: "" },
    context: { type: String, required: true, enum: ["sign-in", "checkout"] },
    termsVersion: { type: String, required: true },
    privacyVersion: { type: String, default: "" },
    wording: { type: String, required: true },
    item: { type: String, default: "" },
    ip: { type: String, default: "" },
    userAgent: { type: String, default: "" },
    at: { type: Date, required: true, default: Date.now },
});
TermsAcceptanceSchema.index({ domain: 1, userId: 1, at: -1 });
TermsAcceptanceSchema.index({ domain: 1, at: 1 });

export default (mongoose.models.TermsAcceptance as
    | Model<TermsAcceptance>
    | undefined) ||
    mongoose.model<TermsAcceptance>("TermsAcceptance", TermsAcceptanceSchema);
