import mongoose, { Model } from "mongoose";

/**
 * Someone signed in, or was given paid content: who, what, when and from where (lib/access-records.ts). Sealed day by
 * day (packages/common-logic/src/utils/record-seal.ts lists the fields sealed), so records are only ever added, and
 * deleted only by the keeping time.
 */
export const ACCESS_KINDS = [
    "sign-in",
    "lesson",
    "ebook",
    "album",
    "download",
    "scorm",
    "tool",
    "copy",
] as const;
export type AccessKind = (typeof ACCESS_KINDS)[number];

export interface AccessRecord {
    domain: mongoose.Types.ObjectId;
    userId: string;
    email: string;
    kind: AccessKind;
    courseId: string;
    lessonId: string;
    // The product and item by name, as they were then.
    item: string;
    file: string;
    ip: string;
    userAgent: string;
    at: Date;
}

const AccessRecordSchema = new mongoose.Schema<AccessRecord>({
    domain: { type: mongoose.Schema.Types.ObjectId, required: true },
    userId: { type: String, required: true },
    email: { type: String, default: "" },
    kind: { type: String, required: true, enum: ACCESS_KINDS },
    courseId: { type: String, default: "" },
    lessonId: { type: String, default: "" },
    item: { type: String, default: "" },
    file: { type: String, default: "" },
    ip: { type: String, default: "" },
    userAgent: { type: String, default: "" },
    at: { type: Date, required: true, default: Date.now },
});
AccessRecordSchema.index({ domain: 1, at: 1 });
AccessRecordSchema.index({ domain: 1, userId: 1, at: -1 });

export default (mongoose.models.AccessRecord as
    | Model<AccessRecord>
    | undefined) ||
    mongoose.model<AccessRecord>("AccessRecord", AccessRecordSchema);
