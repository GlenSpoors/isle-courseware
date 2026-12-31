import mongoose, { Model } from "mongoose";
import { generateUniqueId } from "@courselit/utils";

export interface SubmissionFile {
    mediaId: string;
    originalFileName?: string;
    mimeType?: string;
    size?: number;
    access?: string;
}

export interface SubmissionFeedback {
    authorId: string;
    authorName: string;
    text: string;
    createdAt: Date;
}

export type SubmissionStatus = "submitted" | "done" | "needs-work";

/**
 * What one student handed in for one activity. A student has one submission per
 * activity; handing in again replaces it and puts it back to "submitted" for the mentors.
 */
export interface Submission {
    domain: mongoose.Types.ObjectId;
    submissionId: string;
    courseId: string;
    lessonId: string;
    userId: string;
    text: string;
    files: SubmissionFile[];
    status: SubmissionStatus;
    feedback: SubmissionFeedback[];
    // How many times it has been handed in (1 for the first time).
    version: number;
    createdAt?: Date;
    updatedAt?: Date;
}

const SubmissionSchema = new mongoose.Schema<Submission>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        submissionId: {
            type: String,
            required: true,
            default: generateUniqueId,
        },
        courseId: { type: String, required: true },
        lessonId: { type: String, required: true },
        userId: { type: String, required: true },
        text: { type: String, default: "" },
        files: [
            {
                _id: false,
                mediaId: { type: String, required: true },
                originalFileName: String,
                mimeType: String,
                size: Number,
                access: String,
            },
        ],
        status: {
            type: String,
            enum: ["submitted", "done", "needs-work"],
            default: "submitted",
        },
        feedback: [
            {
                _id: false,
                authorId: { type: String, required: true },
                authorName: { type: String, default: "" },
                text: { type: String, required: true },
                createdAt: { type: Date, default: Date.now },
            },
        ],
        version: { type: Number, default: 1 },
    },
    { timestamps: true },
);

SubmissionSchema.index(
    { domain: 1, lessonId: 1, userId: 1 },
    { unique: true },
);
SubmissionSchema.index({ domain: 1, courseId: 1, status: 1 });

const SubmissionModel =
    (mongoose.models.Submission as Model<Submission> | undefined) ||
    mongoose.model<Submission>("Submission", SubmissionSchema);

export default SubmissionModel;
