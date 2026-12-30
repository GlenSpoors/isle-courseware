import mongoose from "mongoose";

export type EnrolmentStatus =
    | "enrolled"
    | "deferred"
    | "suspended"
    | "withdrawn"
    | "completed";

export const ENROLMENT_STATUSES: EnrolmentStatus[] = [
    "enrolled",
    "deferred",
    "suspended",
    "withdrawn",
    "completed",
];

export interface EnrolmentChange {
    at: Date;
    by: string;
    byName: string;
    // What changed, in words, e.g. "status: enrolled → withdrawn".
    change: string;
}

/**
 * The formal record that a person is enrolled in a course: when, how, and every later change.
 * Changes are only ever appended to `history`, so the record can serve as evidence later.
 */
export interface Enrolment {
    domain: mongoose.Types.ObjectId;
    courseId: string;
    userId: string;
    status: EnrolmentStatus;
    // When they were enrolled (from the purchase or invitation record where there is one).
    enrolledAt: Date;
    // How enrolledAt was known: "purchase record", "staff", "first seen" (estimate).
    dateSource: string;
    // How they came to be enrolled.
    source: "purchase" | "staff" | "invite" | "import" | "unknown";
    // Course start and end for this student (yyyy-mm-dd), if different from the course's.
    startDate?: string;
    endDate?: string;
    // When the status last changed to withdrawn/completed (yyyy-mm-dd).
    statusDate?: string;
    reason?: string;
    notes?: string;
    history: EnrolmentChange[];
    createdAt?: Date;
    updatedAt?: Date;
}

const EnrolmentSchema = new mongoose.Schema<Enrolment>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        courseId: { type: String, required: true },
        userId: { type: String, required: true },
        status: {
            type: String,
            enum: ENROLMENT_STATUSES,
            default: "enrolled",
        },
        enrolledAt: { type: Date, required: true },
        dateSource: { type: String, default: "first seen" },
        source: {
            type: String,
            enum: ["purchase", "staff", "invite", "import", "unknown"],
            default: "unknown",
        },
        startDate: String,
        endDate: String,
        statusDate: String,
        reason: String,
        notes: String,
        history: [
            {
                _id: false,
                at: { type: Date, default: Date.now },
                by: String,
                byName: String,
                change: String,
            },
        ],
    },
    { timestamps: true },
);

EnrolmentSchema.index(
    { domain: 1, courseId: 1, userId: 1 },
    { unique: true },
);

export default mongoose.models.Enrolment ||
    mongoose.model<Enrolment>("Enrolment", EnrolmentSchema);
