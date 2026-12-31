import mongoose from "mongoose";
import { generateUniqueId } from "@courselit/utils";
import {
    Constants,
    Course,
    type ProductAccessType,
    type Group,
} from "@courselit/common-models";
import { MediaSchema } from "./media";
import { EmailSchema } from "./email";

export interface InternalCourse extends Omit<Course, "paymentPlans"> {
    domain: mongoose.Types.ObjectId;
    id: mongoose.Types.ObjectId;
    privacy: ProductAccessType;
    published: boolean;
    isFeatured: boolean;
    tags: string[];
    lessons: any[];
    sales: number;
    customers: string[];
    certificate?: boolean;
    discussions: boolean;
}

export const CourseSchema = new mongoose.Schema<InternalCourse>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        courseId: { type: String, required: true, default: generateUniqueId },
        title: { type: String, required: true },
        slug: { type: String, required: true },
        cost: { type: Number, required: true },
        costType: {
            type: String,
            required: true,
            enum: ["free", "email", "paid"],
        },
        privacy: {
            type: String,
            required: true,
            enum: Object.values(Constants.ProductAccessType),
        },
        type: {
            type: String,
            required: true,
            enum: Object.values(Constants.CourseType),
        },
        kind: { type: String, enum: Object.values(Constants.ProductKind) },
        // Blog posts only: who can read the whole post. public (default), subscribers (any signed-in account,
        // which includes newsletter subscribers: the free email tier), members (a paid membership) or group (an active
        // membership, paid or free, of one of the communities in audienceGroups).
        audience: { type: String, enum: ["public", "subscribers", "members", "group"] },
        audienceGroups: { type: [String], default: undefined },
        // This course's own grade bands (see apps/web/lib/grades.ts); empty = the site's bands.
        gradeBands: { type: mongoose.Schema.Types.Mixed },
        // Staff can switch off students seeing their own attendance for this course (visible by default).
        hideAttendance: { type: Boolean },
        // Author/artist, publisher, year, notes and extra pictures (see apps/web/lib/product-details.ts).
        details: { type: mongoose.Schema.Types.Mixed },
        // The brand the product belongs to (free text, e.g. a label or imprint); used to filter and to match plans.
        brand: { type: String },
        // This product's own theme (overrides its brand's and the site's).
        themeId: { type: String },
        creatorId: { type: String, required: true },
        published: { type: Boolean, required: true, default: false },
        tags: [{ type: String }],
        lessons: [String],
        description: String,
        featuredImage: MediaSchema,
        // Which part of the (square) picture shows: 0 = top, 100 = bottom, in steps of 10.
        featuredImageAnchor: { type: Number, min: 0, max: 100 },
        lessonStyle: { type: mongoose.Schema.Types.Mixed },
        mentors: [{ type: String }],
        groups: [
            {
                name: { type: String, required: true },
                _id: {
                    type: String,
                    required: true,
                    default: generateUniqueId,
                },
                rank: { type: Number, required: true },
                collapsed: { type: Boolean, required: true, default: true },
                lessonsOrder: { type: [String] },
                drip: new mongoose.Schema<Group["drip"]>({
                    type: {
                        type: String,
                        required: true,
                        enum: Constants.dripType,
                    },
                    status: { type: Boolean, required: true, default: false },
                    delayInMillis: { type: Number },
                    dateInUTC: { type: Number },
                    email: EmailSchema,
                }),
            },
        ],
        sales: { type: Number, required: true, default: 0.0 },
        customers: [String],
        pageId: { type: String },
        // paymentPlans: [String],
        defaultPaymentPlan: { type: String },
        leadMagnet: { type: Boolean, required: true, default: false },
        certificate: Boolean,
        discussions: { type: Boolean, required: true, default: false },
    },
    {
        timestamps: true,
    },
);

CourseSchema.index({
    title: "text",
});

CourseSchema.index({ domain: 1, title: 1 }, { unique: true });
CourseSchema.index({ domain: 1, slug: 1 }, { unique: true });

CourseSchema.statics.paginatedFind = async function (this: any, filter,
    options: {
        page?: number;
        limit?: number;
        sort?: number;
    },
) {
    const page = options.page || 1;
    const limit = options.limit || 10;
    const sort = options.sort || -1;
    const skip = (page - 1) * limit;

    const docs = await this.find(filter)
        .sort({ createdAt: sort })
        .lean()
        .skip(skip)
        .limit(limit)
        .exec();
    return docs;
};
