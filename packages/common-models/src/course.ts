import { Media } from "./media";
import Group from "./group";
import { ProductPriceType, CourseType, ProductAccessType } from "./constants";
import Lesson from "./lesson";
import User from "./user";
import { PaymentPlan } from "./payment-plan";

export type ProductPriceType =
    (typeof ProductPriceType)[keyof typeof ProductPriceType];

export type CourseType = (typeof CourseType)[keyof typeof CourseType];
export type ProductAccessType =
    (typeof ProductAccessType)[keyof typeof ProductAccessType];

export interface Course {
    courseId: string;
    title: string;
    description?: string;
    // Default layout and text style for every lesson of the course.
    lessonStyle?: import("./lesson").LessonStyle;
    // userIds of the course's mentors (assigned by an admin).
    mentors?: string[];
    slug: string;
    isFeatured: boolean;
    cost: number;
    costType: ProductPriceType;
    creatorId: string;
    featuredImage: Media;
    /** Which part of the square picture shows: 0 = top … 100 = bottom, steps of 10. */
    featuredImageAnchor?: number;
    isBlog: boolean;
    tags: string[];
    type: CourseType;
    pageId?: string;
    groups?: Group[];
    defaultPaymentPlan?: string;
    createdAt: Date;
    updatedAt: Date;
    leadMagnet?: boolean;
    // album, book, game, art, software, download or course (see Constants.ProductKind).
    kind?: string;
    audience?: string;
    audienceGroups?: string[];
    hideAttendance?: boolean;
    gradeBands?: { grade: string; min: number; label?: string }[];
    // Set by the server when a post is limited and the reader only gets its intro.
    gated?: boolean;
    details?: Record<string, any>;
    brand?: string;
    themeId?: string;
    discussions?: boolean;
    lessons?: Lesson[];
    user: User;
    paymentPlans?: PaymentPlan[];
}
