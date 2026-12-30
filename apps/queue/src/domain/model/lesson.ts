import mongoose, { Model } from "mongoose";
import { LessonSchema } from "@courselit/orm-models";

const LessonModel =
    (mongoose.models.Lesson as Model<any>) ||
    mongoose.model("Lesson", LessonSchema);

export default LessonModel;
