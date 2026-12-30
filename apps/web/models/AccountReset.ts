import mongoose from "mongoose";

/** The password and two-step sign-in were taken off someone's account for them (app/api/account/reset): who did it, and how they knew it was them. */
export interface AccountReset {
    domain: mongoose.Types.ObjectId;
    userId: string;
    by: string;
    byName: string;
    reason: string;
    createdAt?: Date;
}
const AccountResetSchema = new mongoose.Schema<AccountReset>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        userId: { type: String, required: true },
        by: { type: String, required: true },
        byName: { type: String, default: "" },
        reason: { type: String, required: true },
    },
    { timestamps: true },
);
AccountResetSchema.index({ domain: 1, userId: 1 });

export default (mongoose.models.AccountReset as mongoose.Model<AccountReset>) || mongoose.model<AccountReset>("AccountReset", AccountResetSchema);
