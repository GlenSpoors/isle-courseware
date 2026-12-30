import mongoose, { Model } from "mongoose";

/**
 * How many times a track was played on one day (lib/track-plays.ts). A number only: nothing about who listened.
 */
export interface TrackPlay {
    domain: mongoose.Types.ObjectId;
    courseId: string;
    lessonId: string;
    // YYYY-MM-DD (UTC)
    day: string;
    plays: number;
}

const TrackPlaySchema = new mongoose.Schema<TrackPlay>({
    domain: { type: mongoose.Schema.Types.ObjectId, required: true },
    courseId: { type: String, required: true },
    lessonId: { type: String, required: true },
    day: { type: String, required: true },
    plays: { type: Number, required: true, default: 0 },
});
TrackPlaySchema.index({ domain: 1, lessonId: 1, day: 1 }, { unique: true });
TrackPlaySchema.index({ domain: 1, courseId: 1 });

export default (mongoose.models.TrackPlay as Model<TrackPlay> | undefined) ||
    mongoose.model<TrackPlay>("TrackPlay", TrackPlaySchema);
