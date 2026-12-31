import { InternalUser, UserSchema } from "@courselit/orm-models";
import mongoose, { Model } from "mongoose";

const UserModel =
    (mongoose.models.User as Model<InternalUser> | undefined) ||
    mongoose.model<InternalUser>("User", UserSchema);

export type { InternalUser };
export default UserModel;
