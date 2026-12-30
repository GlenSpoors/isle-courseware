import mongoose, { Model } from "mongoose";

/**
 * The register of personal copies (lib/copies): which number went to which account, for which file and order. One entry
 * for each person, file and order; kept like the acceptances, never deleted by the keeping time.
 */
export interface CopyRecord {
    domain: mongoose.Types.ObjectId;
    number: number;
    code: string;
    userId: string;
    email: string;
    name: string;
    courseId: string;
    lessonId: string;
    mediaId: string;
    file: string;
    // The product and item by name, as they were then.
    item: string;
    // Empty for a free copy.
    orderNo: string;
    kind: "pdf" | "epub" | "picture" | "audio" | "video" | "text";
    at: Date;
    lastAt?: Date;
    times: number;
    // Why the finisher could not do this file (the person was given it as it is); empty when it did.
    problem: string;
}

const CopySchema = new mongoose.Schema<CopyRecord>({
    domain: { type: mongoose.Schema.Types.ObjectId, required: true },
    number: { type: Number, required: true },
    // The finisher's name for this copy; empty until the first is made.
    code: { type: String, default: "" },
    userId: { type: String, required: true },
    email: { type: String, default: "" },
    name: { type: String, default: "" },
    courseId: { type: String, default: "" },
    lessonId: { type: String, default: "" },
    mediaId: { type: String, required: true },
    file: { type: String, default: "" },
    item: { type: String, default: "" },
    orderNo: { type: String, default: "" },
    kind: { type: String, required: true, enum: ["pdf", "epub", "picture", "audio", "video", "text"] },
    at: { type: Date, required: true, default: Date.now },
    lastAt: { type: Date },
    times: { type: Number, default: 0 },
    problem: { type: String, default: "" },
});
CopySchema.index({ domain: 1, number: 1 }, { unique: true });
CopySchema.index(
    { domain: 1, userId: 1, mediaId: 1, orderNo: 1 },
    { unique: true },
);

export default (mongoose.models.CopyRecord as Model<CopyRecord> | undefined) ||
    mongoose.model<CopyRecord>("CopyRecord", CopySchema);
