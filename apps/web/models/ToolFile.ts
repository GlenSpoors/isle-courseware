import mongoose from "mongoose";

/**
 * One file of a hosted HTML tool (see lib/hosted-tool.ts). Kept in MongoDB so it is covered by
 * the normal database backup and needs no extra storage. A tool is all the files sharing a toolId.
 */
const ToolFileSchema = new mongoose.Schema(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        toolId: { type: String, required: true },
        // Path inside the tool, e.g. "index.html" or "img/logo.png" (no leading slash, no "..").
        path: { type: String, required: true },
        contentType: { type: String, required: true },
        size: { type: Number, required: true },
        data: { type: Buffer, required: true },
    },
    { timestamps: true },
);
ToolFileSchema.index({ toolId: 1, path: 1 }, { unique: true });

export default mongoose.models.ToolFile ||
    mongoose.model("ToolFile", ToolFileSchema);
