import mongoose from "mongoose";

/**
 * A picture chosen from the library is used in more than one place, so removing it from one place must never delete
 * the file. Files listed here are kept by `deleteMedia` (services/medialit.ts); they stay in the library.
 */
export interface SharedMedia {
    domain: mongoose.Types.ObjectId;
    mediaId: string;
    createdAt?: Date;
}

const SharedMediaSchema = new mongoose.Schema<SharedMedia>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        mediaId: { type: String, required: true },
    },
    { timestamps: true },
);
SharedMediaSchema.index({ mediaId: 1 }, { unique: true });

export default (mongoose.models.SharedMedia as mongoose.Model<SharedMedia>) ||
    mongoose.model<SharedMedia>("SharedMedia", SharedMediaSchema);
