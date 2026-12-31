import { InternalMembership, MembershipSchema } from "@courselit/orm-models";
import type { PaginatedModel } from "@courselit/orm-models";
import mongoose from "mongoose";

const MembershipModel =
    (mongoose.models.Membership as PaginatedModel<InternalMembership> | undefined) ||
    mongoose.model<InternalMembership, PaginatedModel<InternalMembership>>("Membership", MembershipSchema);

export type { InternalMembership };
export default MembershipModel;
