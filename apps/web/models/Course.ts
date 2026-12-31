import { InternalCourse, CourseSchema } from "@courselit/orm-models";
import type { PaginatedModel } from "@courselit/orm-models";
import mongoose from "mongoose";

const CourseModel =
    (mongoose.models.Course as PaginatedModel<InternalCourse> | undefined) ||
    mongoose.model<InternalCourse, PaginatedModel<InternalCourse>>("Course", CourseSchema);

export type { InternalCourse };
export default CourseModel;
