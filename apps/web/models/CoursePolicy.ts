import mongoose from "mongoose";

export interface PolicyPage {
    key: string;
    title: string;
    // Plain text; blank lines separate paragraphs.
    body: string;
    visible: boolean;
}

/**
 * Academic policy pages of one course (assessment, appeals, …). Off by default; a course that
 * is not accredited just leaves them off and nothing about them shows to students.
 */
export interface CoursePolicy {
    domain: mongoose.Types.ObjectId;
    courseId: string;
    enabled: boolean;
    pages: PolicyPage[];
    updatedBy?: string;
}

const CoursePolicySchema = new mongoose.Schema<CoursePolicy>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        courseId: { type: String, required: true },
        enabled: { type: Boolean, default: false },
        pages: [
            {
                _id: false,
                key: { type: String, required: true },
                title: { type: String, required: true },
                body: { type: String, default: "" },
                visible: { type: Boolean, default: true },
            },
        ],
        updatedBy: String,
    },
    { timestamps: true },
);
CoursePolicySchema.index({ domain: 1, courseId: 1 }, { unique: true });

export default mongoose.models.CoursePolicy ||
    mongoose.model<CoursePolicy>("CoursePolicy", CoursePolicySchema);
