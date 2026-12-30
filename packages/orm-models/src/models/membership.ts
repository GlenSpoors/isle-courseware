import type { Membership } from "@courselit/common-models";
import mongoose, { Document } from "mongoose";
import { Constants } from "@courselit/common-models";
import { generateUniqueId } from "@courselit/utils";

const { MembershipEntityType, MembershipStatus, MembershipRole } = Constants;

export interface InternalMembership extends Membership, Document {
    domain: mongoose.Types.ObjectId;
    stripeCustomerId?: string;
    cancelAtPeriodEnd?: boolean;
    accessUntil?: Date;
    paymentFailedNotices?: string[];
}

export const MembershipSchema = new mongoose.Schema<InternalMembership>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        membershipId: {
            type: String,
            required: true,
            unique: true,
            default: generateUniqueId,
        },
        userId: { type: String, required: true },
        paymentPlanId: { type: String, required: true },
        entityId: { type: String, required: true },
        entityType: {
            type: String,
            enum: Object.values(MembershipEntityType),
            required: true,
        },
        sessionId: { type: String, required: true, default: generateUniqueId },
        isIncludedInPlan: { type: Boolean, default: false },
        status: {
            type: String,
            enum: Object.values(MembershipStatus),
            default: MembershipStatus.PENDING,
        },
        role: {
            type: String,
            enum: Object.values(MembershipRole),
        },
        joiningReason: { type: String },
        rejectionReason: { type: String },
        subscriptionId: { type: String },
        subscriptionMethod: { type: String },
        // Stripe's customer for this purchase, used to open the self-service billing portal.
        stripeCustomerId: { type: String },
        // The owner asked for the subscription to stop at the end of the period already paid for:
        // it stays active until accessUntil, then Stripe ends it (customer.subscription.deleted).
        cancelAtPeriodEnd: { type: Boolean },
        accessUntil: { type: Date },
        // "<stripe invoice>:<attempt>" of each failed-payment notice already sent, so a repeated event sends nothing.
        paymentFailedNotices: { type: [String], default: undefined },
    },
    {
        timestamps: true,
    },
);

MembershipSchema.statics.paginatedFind = async function (this: any, filter, options) {
    const page = options.page || 1;
    const limit = options.limit || 10;
    const skip = (page - 1) * limit;

    const docs = await this.find(filter).skip(skip).limit(limit).exec();
    return docs;
};
