import mongoose from "mongoose";
import { generateUniqueId } from "@courselit/utils";

export type AttendanceStatus = "present" | "absent" | "late" | "excused";

/** One class meeting of a course, e.g. "Week 3" on a date. */
export interface AttendanceSession {
    domain: mongoose.Types.ObjectId;
    courseId: string;
    sessionId: string;
    title: string;
    // yyyy-mm-dd, optional
    date?: string;
    createdAt?: Date;
}

const AttendanceSessionSchema = new mongoose.Schema<AttendanceSession>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        courseId: { type: String, required: true },
        sessionId: {
            type: String,
            required: true,
            default: generateUniqueId,
        },
        title: { type: String, required: true },
        date: String,
    },
    { timestamps: true },
);
AttendanceSessionSchema.index({ domain: 1, courseId: 1 });
AttendanceSessionSchema.index({ domain: 1, sessionId: 1 }, { unique: true });

/** One student's attendance at one session; absent record = not marked yet. */
export interface AttendanceMark {
    domain: mongoose.Types.ObjectId;
    courseId: string;
    sessionId: string;
    userId: string;
    status: AttendanceStatus;
    markedBy: string;
    updatedAt?: Date;
}

const AttendanceMarkSchema = new mongoose.Schema<AttendanceMark>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        courseId: { type: String, required: true },
        sessionId: { type: String, required: true },
        userId: { type: String, required: true },
        status: {
            type: String,
            enum: ["present", "absent", "late", "excused"],
            required: true,
        },
        markedBy: { type: String, required: true },
    },
    { timestamps: true },
);
AttendanceMarkSchema.index(
    { domain: 1, sessionId: 1, userId: 1 },
    { unique: true },
);
AttendanceMarkSchema.index({ domain: 1, courseId: 1, userId: 1 });

export const AttendanceSessionModel =
    mongoose.models.AttendanceSession ||
    mongoose.model<AttendanceSession>("AttendanceSession", AttendanceSessionSchema);

export const AttendanceMarkModel =
    mongoose.models.AttendanceMark ||
    mongoose.model<AttendanceMark>("AttendanceMark", AttendanceMarkSchema);
