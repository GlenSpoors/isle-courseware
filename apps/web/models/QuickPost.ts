import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import MediaSchema from "./Media";

/** A short post in the Feed: a few words and up to a few pictures, sounds or videos. Not a blog post. */
export interface QuickPost {
    domain: mongoose.Types.ObjectId;
    postId: string;
    userId: string;
    text: string;
    media: { kind: "image" | "audio" | "video"; media: any }[];
    deleted: boolean;
    createdAt?: Date;
}

const QuickPostSchema = new mongoose.Schema<QuickPost>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        postId: { type: String, required: true, default: () => randomBytes(10).toString("hex") },
        userId: { type: String, required: true },
        text: { type: String, default: "" },
        media: [
            {
                kind: { type: String, enum: ["image", "audio", "video"], required: true },
                media: MediaSchema,
                _id: false,
            },
        ],
        deleted: { type: Boolean, default: false },
    },
    { timestamps: true },
);
QuickPostSchema.index({ domain: 1, postId: 1 }, { unique: true });
QuickPostSchema.index({ domain: 1, deleted: 1, createdAt: -1 });

export default (mongoose.models.QuickPost as mongoose.Model<QuickPost>) ||
    mongoose.model<QuickPost>("QuickPost", QuickPostSchema);
