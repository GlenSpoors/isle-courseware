import { generateUniqueId } from "@courselit/utils";
import mongoose from "mongoose";
import { ProgressSchema } from "./progress";
import { Constants, User } from "@courselit/common-models";
import { MediaSchema } from "../media";

export interface InternalUser extends Omit<User, "domain"> {
    _id: mongoose.Types.ObjectId;
    domain: mongoose.Types.ObjectId;
    unsubscribeToken: string;
    // Secret in the address of the person's calendar feed (made on first use).
    calendarToken?: string;
    // Products the person says they own elsewhere (Redbubble, a bookshop…): an honour-system mark, not a purchase.
    ownedElsewhere?: { courseId: string; at: Date }[];
    // The person turned off reminder emails (live sessions, due dates) with the link in them.
    remindersOff?: boolean;
    // Progress in products the person no longer has (see lib/tier-access.ts).
    endedPurchases?: any[];
}

export const UserSchema = new mongoose.Schema<InternalUser>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        userId: { type: String, required: true, default: generateUniqueId },
        email: { type: String, required: true },
        active: { type: Boolean, required: true, default: true },
        name: { type: String, required: false },
        purchases: [ProgressSchema],
        // Products taken back (refund, cancelled or ended membership): their progress waits here and returns if the
        // person gets the product again. Never grants access.
        endedPurchases: [ProgressSchema],
        bio: { type: String },
        permissions: [String],
        subscribedToUpdates: { type: Boolean, default: true },
        lead: {
            type: String,
            required: true,
            enum: Constants.leads,
            default: Constants.leads[0],
        },
        tags: [String],
        unsubscribeToken: {
            type: String,
            required: true,
            default: generateUniqueId,
        },
        avatar: MediaSchema,
        calendarToken: { type: String, index: true, sparse: true },
        remindersOff: { type: Boolean, default: false },
        ownedElsewhere: [
            {
                _id: false,
                courseId: { type: String, required: true },
                at: { type: Date, default: Date.now },
            },
        ],
    },
    {
        timestamps: true,
    },
);

UserSchema.index({
    email: "text",
    name: "text",
});

UserSchema.index(
    {
        domain: 1,
        email: 1,
    },
    { unique: true },
);
