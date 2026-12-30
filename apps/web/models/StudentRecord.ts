import mongoose from "mongoose";

/**
 * Extra details staff keep about a person, across all courses: their student id number,
 * contact details and private notes. The name, email and picture stay on the account.
 * Marks and attendance refer to people by userId, so this is the one place for accreditation
 * details to be added later.
 */
export interface StudentRecord {
    domain: mongoose.Types.ObjectId;
    userId: string;
    studentNumber: string;
    phone?: string;
    notes?: string;
    // A picture set by staff (an ID photo); it is shown instead of the account's own picture.
    photo?: Record<string, unknown>;
    createdAt?: Date;
    updatedAt?: Date;
}

const StudentRecordSchema = new mongoose.Schema<StudentRecord>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        userId: { type: String, required: true },
        studentNumber: { type: String, required: true },
        phone: String,
        notes: String,
        photo: { type: mongoose.Schema.Types.Mixed },
    },
    { timestamps: true },
);

StudentRecordSchema.index({ domain: 1, userId: 1 }, { unique: true });
StudentRecordSchema.index({ domain: 1, studentNumber: 1 }, { unique: true });

export default mongoose.models.StudentRecord ||
    mongoose.model<StudentRecord>("StudentRecord", StudentRecordSchema);
