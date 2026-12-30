import { Community } from "@courselit/common-models";
import { generateUniqueId } from "@courselit/utils";
import mongoose from "mongoose";
import { MediaSchema } from "./media";

export interface InternalCommunity extends Omit<Community, "paymentPlans"> {
    domain: mongoose.Types.ObjectId;
    createdAt: Date;
    updatedAt: Date;
    deleted: boolean;
    includes?: { all?: boolean; brands?: string[] };
}

export const CommunitySchema = new mongoose.Schema<InternalCommunity>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        communityId: {
            type: String,
            required: true,
            unique: true,
            default: generateUniqueId,
        },
        name: { type: String, required: true },
        slug: { type: String, required: true },
        description: { type: mongoose.Schema.Types.Mixed, default: null },
        banner: { type: mongoose.Schema.Types.Mixed, default: null },
        enabled: { type: Boolean, default: false },
        categories: { type: [String], default: ["General"] },
        autoAcceptMembers: { type: Boolean, default: false },
        joiningReasonText: { type: String },
        pageId: { type: String, required: true },
        defaultPaymentPlan: { type: String },
        // What a membership gives access to besides the products picked in its plan: { all: true } for every published
        // product, and/or { brands: ["Some Brand"] } for every published product of those brands (new ones too).
        includes: { type: mongoose.Schema.Types.Mixed },
        featuredImage: MediaSchema,
        deleted: { type: Boolean, default: false },
    },
    {
        timestamps: true,
    },
);

CommunitySchema.index({ domain: 1, name: 1 }, { unique: true });
CommunitySchema.index({ domain: 1, slug: 1 }, { unique: true });

CommunitySchema.statics.paginatedFind = async function (this: any, filter, options) {
    const page = options.page || 1;
    const limit = options.limit || 10;
    const sort = options.sort || -1;
    const skip = (page - 1) * limit;

    const docs = await this.find(filter)
        .sort({ createdAt: sort })
        .skip(skip)
        .limit(limit)
        .exec();
    return docs;
};
