import type { InternalCommunity } from "@courselit/orm-models";
import { CommunitySchema } from "@courselit/orm-models";
import type { PaginatedModel } from "@courselit/orm-models";
import mongoose from "mongoose";

const CommunityModel =
    (mongoose.models.Community as PaginatedModel<InternalCommunity> | undefined) ||
    mongoose.model<InternalCommunity, PaginatedModel<InternalCommunity>>("Community", CommunitySchema);

export { InternalCommunity };
export default CommunityModel;
