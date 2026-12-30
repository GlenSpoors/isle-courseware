import mongoose from "mongoose";

/**
 * Members' reports to the site's owner (Dashboard → Report a problem; the owner's Dashboard → Reports).
 * A report goes on the reporter's file: the owner sees how many reports each person has made.
 * Proof files (up to six pictures or PDFs) are kept here in the database, never in the public file service,
 * and only people who manage the site or its users can open them.
 */
export const REPORT_TYPES = [
    ["abuse", "Abuse or harassment"],
    ["theft", "Theft of work"],
    ["nonpayment", "Not paid for work"],
    ["nondelivery", "Work not handed over"],
    ["other", "Something else"],
] as const;
export const REPORT_STATUSES = [
    ["unviewed", "Unviewed"],
    ["viewed", "Viewed"],
    ["mediation", "In mediation"],
    ["resolved", "Resolved"],
    ["insufficient", "Insufficient evidence"],
] as const;

export interface ReportFileInfo {
    n: number;
    name: string;
    type: string;
    size: number;
    sha256: string;
}
export interface Report {
    domain: mongoose.Types.ObjectId;
    by: string; // the reporter's userId
    byName: string;
    byEmail: string;
    type: string;
    subject: string;
    link: string;
    text: string;
    files: ReportFileInfo[];
    status: string;
    note: string;
    history: { at: Date; from: string; to: string }[];
    createdAt?: Date;
}
export interface ReportFile {
    domain: mongoose.Types.ObjectId;
    report: mongoose.Types.ObjectId;
    n: number;
    type: string;
    data: Buffer;
}

const ReportSchema = new mongoose.Schema<Report>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        by: { type: String, required: true },
        byName: { type: String, default: "" },
        byEmail: { type: String, default: "" },
        type: { type: String, required: true },
        subject: { type: String, required: true },
        link: { type: String, default: "" },
        text: { type: String, required: true },
        files: [{ _id: false, n: Number, name: String, type: { type: String }, size: Number, sha256: String }],
        status: { type: String, default: "unviewed" },
        note: { type: String, default: "" },
        history: [{ _id: false, at: Date, from: String, to: String }],
    },
    { timestamps: true },
);
ReportSchema.index({ domain: 1, createdAt: -1 });
ReportSchema.index({ domain: 1, by: 1 });

const ReportFileSchema = new mongoose.Schema<ReportFile>({
    domain: { type: mongoose.Schema.Types.ObjectId, required: true },
    report: { type: mongoose.Schema.Types.ObjectId, required: true },
    n: { type: Number, required: true },
    type: { type: String, required: true },
    data: { type: Buffer, required: true },
});
ReportFileSchema.index({ report: 1, n: 1 }, { unique: true });

export const ReportModel =
    (mongoose.models.Report as mongoose.Model<Report>) || mongoose.model<Report>("Report", ReportSchema);
export const ReportFileModel =
    (mongoose.models.ReportFile as mongoose.Model<ReportFile>) || mongoose.model<ReportFile>("ReportFile", ReportFileSchema);
