import mongoose, { Model } from "mongoose";
import { generateUniqueId } from "@courselit/utils";

/** Something that is marked in a course: an activity, a quiz, an exam, participation… */
export interface Assessment {
    domain: mongoose.Types.ObjectId;
    courseId: string;
    assessmentId: string;
    title: string;
    // Free text grouping, e.g. "Assignment", "Exam", "Participation".
    category: string;
    maxMark: number;
    // Share of the course total, in percent (0 = not counted in the total).
    weight: number;
    // The activity (or other lesson) this assessment is for; its feedback can carry a mark.
    lessonId?: string;
    // yyyy-mm-dd
    dueDate?: string;
    // Archived assessments are hidden but keep their marks, because marks are never deleted.
    archived: boolean;
    order: number;
    createdAt?: Date;
    updatedAt?: Date;
}

const AssessmentSchema = new mongoose.Schema<Assessment>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        courseId: { type: String, required: true },
        assessmentId: {
            type: String,
            required: true,
            default: generateUniqueId,
        },
        title: { type: String, required: true },
        category: { type: String, default: "" },
        maxMark: { type: Number, required: true, default: 100 },
        weight: { type: Number, default: 0 },
        lessonId: String,
        dueDate: String,
        archived: { type: Boolean, default: false },
        order: { type: Number, default: 0 },
    },
    { timestamps: true },
);
AssessmentSchema.index({ domain: 1, courseId: 1 });
AssessmentSchema.index({ domain: 1, assessmentId: 1 }, { unique: true });

export interface MarkChange {
    at: Date;
    by: string;
    byName: string;
    action: string;
    from: number | null;
    to: number | null;
    releasedFrom: boolean;
    releasedTo: boolean;
    reason?: string;
}

/**
 * One student's mark for one assessment. The master repository: every course feeds into it.
 * History is only ever appended to, so each change can be explained later.
 */
export interface Mark {
    domain: mongoose.Types.ObjectId;
    courseId: string;
    assessmentId: string;
    userId: string;
    value: number | null;
    // Students only see a mark once it is released.
    released: boolean;
    note?: string;
    history: MarkChange[];
    createdAt?: Date;
    updatedAt?: Date;
}

const MarkSchema = new mongoose.Schema<Mark>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        courseId: { type: String, required: true },
        assessmentId: { type: String, required: true },
        userId: { type: String, required: true },
        value: { type: Number, default: null },
        released: { type: Boolean, default: false },
        note: String,
        history: [
            {
                _id: false,
                at: { type: Date, default: Date.now },
                by: String,
                byName: String,
                action: String,
                from: Number,
                to: Number,
                releasedFrom: Boolean,
                releasedTo: Boolean,
                reason: String,
            },
        ],
    },
    { timestamps: true },
);
MarkSchema.index({ domain: 1, assessmentId: 1, userId: 1 }, { unique: true });
MarkSchema.index({ domain: 1, courseId: 1 });
MarkSchema.index({ domain: 1, userId: 1 });

export const AssessmentModel =
    (mongoose.models.Assessment as Model<Assessment> | undefined) ||
    mongoose.model<Assessment>("Assessment", AssessmentSchema);

export const MarkModel =
    (mongoose.models.Mark as Model<Mark> | undefined) ||
    mongoose.model<Mark>("Mark", MarkSchema);
