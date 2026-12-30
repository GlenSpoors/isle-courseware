import mongoose, { Model } from "mongoose";

/** Every wording the Terms and Privacy pages have had while acceptance was asked for, kept word for word. */
export interface TermsVersion {
    domain: mongoose.Types.ObjectId;
    kind: "terms" | "privacy";
    // SHA-256 of the text.
    versionId: string;
    text: string;
    firstSeenAt: Date;
}

const TermsVersionSchema = new mongoose.Schema<TermsVersion>({
    domain: { type: mongoose.Schema.Types.ObjectId, required: true },
    kind: { type: String, required: true, enum: ["terms", "privacy"] },
    versionId: { type: String, required: true },
    text: { type: String, required: true },
    firstSeenAt: { type: Date, required: true, default: Date.now },
});
TermsVersionSchema.index(
    { domain: 1, kind: 1, versionId: 1 },
    { unique: true },
);

export default (mongoose.models.TermsVersion as
    | Model<TermsVersion>
    | undefined) ||
    mongoose.model<TermsVersion>("TermsVersion", TermsVersionSchema);
