/**
 * Business logic for managing courses.
 */
import { AUDIENCES, gatePost } from "@/lib/blog-audience";
import CommunityModel from "@models/Community";
import CourseModel from "@/models/Course";
import {
    deleteProductDiscussionData,
    InternalCourse,
} from "@courselit/orm-models";
import UserModel from "@/models/User";
import { Media, User } from "@courselit/common-models";
import { responses } from "@/config/strings";
import { checkIfAuthenticated, validateOffset } from "@/lib/graphql";
import constants from "@/config/constants";
import {
    getPaginatedCoursesForAdmin,
    setupBlog,
    setupCourse,
    validateCourse,
} from "./helpers";
import LessonModel from "@/models/Lesson";
import GQLContext from "@/models/GQLContext";
import Filter from "./models/filter";
import mongoose from "mongoose";
import {
    Constants,
    Group,
    Membership,
    MembershipStatus,
    Progress,
    PaymentPlan,
    Course,
} from "@courselit/common-models";
import { deleteAllLessons } from "../lessons/logic";
import { deleteMedia, sealMedia } from "@/services/medialit";
import {
    deleteProductDetailsMedia,
    prepareProductDetails, redactPrinting } from "@/lib/product-details";
import PageModel from "@/models/Page";
import { getPrevNextCursor } from "../lessons/helpers";
import {
    checkPermission,
    extractMediaIDs,
    generateUniqueId,
} from "@courselit/utils";
import { error } from "@/services/logger";
import {
    deleteProductsFromPaymentPlans,
    getPlans,
} from "../paymentplans/logic";
import MembershipModel from "@models/Membership";
import { getActivities } from "../activities/logic";
import { verifyMandatoryTags } from "../mails/helpers";
import type { Email } from "@courselit/email-editor";
import PaymentPlanModel from "@models/PaymentPlan";
import CertificateTemplateModel, {
    CertificateTemplate,
} from "@models/CertificateTemplate";
import CertificateModel from "@models/Certificate";
import ActivityModel from "@models/Activity";
import NotificationModel from "@models/Notification";
import getDeletedMediaIds from "@/lib/get-deleted-media-ids";
import { deletePageInternal } from "../pages/logic";
import { replaceTempMediaWithSealedMediaInProseMirrorDoc } from "@/lib/replace-temp-media-with-sealed-media-in-prosemirror-doc";
import { validateSlug, isDuplicateKeyError } from "../pages/helpers";
import {
    canManageCourseInContext,
    getCourseManagementAccess,
} from "./permissions";

const { open, itemsPerPage, blogPostSnippetLength, permissions } = constants;

export const getCourseOrThrow = async (
    id: mongoose.Types.ObjectId | undefined,
    ctx: GQLContext,
    courseId?: string,
): Promise<InternalCourse> => {
    checkIfAuthenticated(ctx);

    const query = courseId
        ? {
              courseId,
          }
        : {
              _id: id,
          };

    const course = await CourseModel.findOne({
        ...query,
        domain: ctx.subdomain._id,
    });

    if (!course) {
        throw new Error(responses.item_not_found);
    }

    const access = getCourseManagementAccess(course, ctx);

    if (!access.canManage) {
        if (!access.isOwner) {
            throw new Error(responses.item_not_found);
        }

        throw new Error(responses.action_not_allowed);
    }

    return course;
};

async function formatCourse(
    courseId: string,
    ctx: GQLContext,
    includeUnpublishedLessons: boolean = false,
    isPreview: boolean = false,
) {
    const course: InternalCourse | null = (await CourseModel.findOne({
        courseId,
        domain: ctx.subdomain._id,
    }).lean()) as unknown as InternalCourse;

    const paymentPlans = await getPlans({
        entityId: course!.courseId,
        entityType: Constants.MembershipEntityType.COURSE,
        ctx,
    });

    if (
        course.type === Constants.CourseType.COURSE ||
        course.type === Constants.CourseType.MEDIA
    ) {
        const { nextLesson } = await getPrevNextCursor(
            course.courseId,
            ctx.subdomain._id,
            undefined,
            !includeUnpublishedLessons,
        );
        (course as any).firstLesson = nextLesson;
    }

    const sortedGroups = course!.groups
        ?.map((group: any) => ({
            ...group,
            id: group._id,
        }))
        .sort(
            (groupA: any, groupB: any) =>
                (groupA.rank ?? Number.MAX_SAFE_INTEGER) -
                (groupB.rank ?? Number.MAX_SAFE_INTEGER),
        );

    // The printer, print file and proof of a physical item are for the people who manage the product only.
    let canSeePrinting = false;
    try {
        canSeePrinting = !!ctx.user && canManageCourseInContext(course as any, ctx);
    } catch {
        canSeePrinting = false;
    }
    const result = {
        ...course,
        ...(canSeePrinting ? {} : { details: redactPrinting((course as any).details) }),
        groups: sortedGroups,
        paymentPlans,
        isPreview,
    };
    return result;
}

export const getCourse = async (
    id: string,
    ctx: GQLContext,
    asGuest: boolean = false,
    preview: boolean = false,
) => {
    const course: InternalCourse | null = (await CourseModel.findOne({
        courseId: id,
        domain: ctx.subdomain._id,
    }).lean()) as unknown as InternalCourse | null;

    if (!course) {
        throw new Error(responses.item_not_found);
    }

    const isPreview =
        !asGuest && preview && canManageCourseInContext(course, ctx);

    if (isPreview) {
        return await formatCourse(course.courseId, ctx, true, true);
    }

    if (course.published) {
        const formattedCourse = await gatePost(
            await formatCourse(course.courseId, ctx, false, false),
            ctx,
        );
        return asGuest
            ? { ...formattedCourse, __forcePublishedLessons: true }
            : formattedCourse;
    } else {
        return null;
    }
};

const typeOfKind = (kind?: string): "course" | "media" =>
    !kind || kind === Constants.ProductKind.COURSE ? Constants.CourseType.COURSE : Constants.CourseType.MEDIA;

export const createCourse = async (
    courseData: { title: string; type: Filter; kind?: string },
    ctx: GQLContext,
) => {
    checkIfAuthenticated(ctx);
    if (
        !checkPermission(ctx.user.permissions, [
            permissions.manageAnyCourse,
            permissions.manageCourse,
        ])
    ) {
        throw new Error(responses.action_not_allowed);
    }

    if (courseData.type === "blog") {
        return await setupBlog({
            title: courseData.title,
            ctx,
        });
    } else {
        // The kind decides the type: only a course is a course, everything else is media.
        const known = (Object.values(Constants.ProductKind) as string[]).includes(courseData.kind ?? "");
        const kind = known
            ? courseData.kind
            : courseData.type === Constants.CourseType.MEDIA
              ? Constants.ProductKind.DOWNLOAD
              : undefined;
        return await setupCourse({
            title: courseData.title,
            type: typeOfKind(kind),
            kind,
            ctx,
        });
    }
};

/**
 * Makes a draft copy of a product to start a variation from: the settings, kind, brand,
 * theme, text, and the sessions/items with their text. Pictures and uploaded files are NOT
 * copied (deleting one product deletes its files, so sharing them would break the other);
 * plans, members and sales start empty.
 */
export const duplicateCourse = async (id: string, ctx: GQLContext) => {
    const source: any = await getCourseOrThrow(undefined, ctx, id);
    if (
        source.type !== Constants.CourseType.COURSE &&
        source.type !== Constants.CourseType.MEDIA
    ) {
        throw new Error(responses.action_not_allowed);
    }

    let title = `${source.title} (copy)`;
    for (let n = 2; n < 100; n++) {
        const taken = await CourseModel.exists({
            domain: ctx.subdomain._id,
            title,
        });
        if (!taken) break;
        title = `${source.title} (copy ${n})`;
    }

    const copy: any = await setupCourse({
        title,
        type: source.type,
        kind: source.kind,
        ctx,
    });

    const hasMedia = (value: unknown) =>
        value !== undefined && /mediaId/.test(JSON.stringify(value));

    // Sessions/groups and their items, with new ids.
    const groupIds = new Map<string, string>();
    for (const group of source.groups ?? []) {
        groupIds.set(String(group._id), generateUniqueId());
    }
    const sourceLessons = await LessonModel.find({
        domain: ctx.subdomain._id,
        courseId: source.courseId,
    }).lean();
    const lessonIds = new Map<string, string>();
    for (const lesson of sourceLessons as any[]) {
        lessonIds.set(lesson.lessonId, generateUniqueId());
    }
    for (const lesson of sourceLessons as any[]) {
        const { _id, __v, media, ...rest } = lesson;
        void _id;
        void __v;
        void media;
        await LessonModel.create({
            ...rest,
            lessonId: lessonIds.get(lesson.lessonId),
            courseId: copy.courseId,
            groupId: groupIds.get(lesson.groupId) ?? lesson.groupId,
            parentLessonId: lesson.parentLessonId
                ? lessonIds.get(lesson.parentLessonId)
                : undefined,
            creatorId: ctx.user.userId,
            // Anything that needed an uploaded file or picture waits for it before going live.
            content: hasMedia(lesson.content) ? {} : lesson.content,
            published: false,
        });
    }

    const details = source.details ? { ...source.details } : undefined;
    if (details) {
        delete details.photos;
        // The copy keeps the colours and lettering; pictures belong to one product (deleting one must not empty the other).
        if (details.look) details.look = { ...details.look, pictures: undefined };
    }

    copy.groups = (source.groups ?? []).map((group: any) => ({
        name: group.name,
        _id: groupIds.get(String(group._id)),
        rank: group.rank,
        collapsed: group.collapsed,
        lessonsOrder: (group.lessonsOrder ?? [])
            .map((lessonId: string) => lessonIds.get(lessonId))
            .filter(Boolean),
        ...(group.drip ? { drip: group.drip } : {}),
    }));
    if (!copy.groups.length) {
        // Keep the group made by setup if the source somehow had none.
        copy.groups = undefined;
    }
    copy.lessons = Array.from(lessonIds.values());
    copy.description = hasMedia(source.description)
        ? undefined
        : source.description;
    copy.details = details;
    copy.brand = source.brand;
    copy.themeId = source.themeId;
    copy.lessonStyle = source.lessonStyle;
    copy.mentors = source.mentors;
    copy.tags = source.tags;
    copy.discussions = source.discussions;
    copy.leadMagnet = source.leadMagnet;
    copy.certificate = source.certificate;
    copy.featuredImageAnchor = source.featuredImageAnchor;
    await copy.save();

    // The page design (without any pictures).
    const sourcePage: any = await PageModel.findOne({
        domain: ctx.subdomain._id,
        pageId: source.pageId,
    }).lean();
    if (sourcePage && !hasMedia(sourcePage.layout)) {
        await PageModel.updateOne(
            { domain: ctx.subdomain._id, pageId: copy.pageId },
            {
                $set: {
                    layout: sourcePage.layout,
                    draftLayout: sourcePage.layout,
                },
            },
        );
    }

    return copy;
};

const canOwnProducts = {
    active: true,
    permissions: { $in: [permissions.manageCourse, permissions.manageAnyCourse] },
};

/** The people a product can belong to: those who may manage products. For people who manage every product. */
export async function getProductOwners(ctx: GQLContext) {
    checkIfAuthenticated(ctx);
    if (!checkPermission(ctx.user.permissions, [permissions.manageAnyCourse])) {
        throw new Error(responses.action_not_allowed);
    }
    return UserModel.find({ domain: ctx.subdomain._id, ...canOwnProducts }).sort({ name: 1, email: 1 }).limit(200);
}

async function checkNewOwner(userId: string, ctx: GQLContext) {
    if (!checkPermission(ctx.user.permissions, [permissions.manageAnyCourse])) {
        throw new Error(responses.action_not_allowed);
    }
    if (!(await UserModel.exists({ domain: ctx.subdomain._id, userId, ...canOwnProducts }))) {
        throw new Error("The owner must be someone who can manage products.");
    }
}

export const updateCourse = async (
    courseData: Partial<InternalCourse & { id: string }>,
    ctx: GQLContext,
) => {
    let course = await getCourseOrThrow(undefined, ctx, courseData.id);

    if (
        typeof courseData.title === "string" &&
        courseData.title.trim() &&
        courseData.title !== course.title
    ) {
        const conflictingCourse = await CourseModel.findOne({
            domain: ctx.subdomain._id,
            title: courseData.title,
            courseId: { $ne: course.courseId },
        }).select("_id");

        if (conflictingCourse) {
            throw new Error(responses.page_id_already_exists);
        }
    }

    const ownerBefore = course.creatorId;
    const mediaIdsMarkedForDeletion: string[] = [];
    if (Object.prototype.hasOwnProperty.call(courseData, "description")) {
        const nextDescription = (courseData.description ?? "") as string;
        mediaIdsMarkedForDeletion.push(
            ...getDeletedMediaIds(course.description || "", nextDescription),
        );
    }

    for (const key of Object.keys(courseData)) {
        if (key === "id" || key === "slug") {
            continue;
        }

        if (key === "details") {
            course.details = courseData.details
                ? await prepareProductDetails(
                      courseData.details as unknown as string,
                      course.details,
                  )
                : undefined;
            continue;
        }

        if (key === "kind") {
            if (course.type === Constants.CourseType.BLOG) throw new Error(responses.action_not_allowed);
            const wanted = String(courseData.kind ?? "");
            if (!(Object.values(Constants.ProductKind) as string[]).includes(wanted)) throw new Error(responses.invalid_input);
            course.kind = wanted;
            course.type = typeOfKind(wanted);
            // Certificates are for courses.
            if (course.type !== Constants.CourseType.COURSE) course.certificate = false;
            continue;
        }

        if (key === "audience") {
            const wanted = String((courseData as any).audience ?? "");
            course.audience = (AUDIENCES as readonly string[]).includes(wanted) ? (wanted as any) : "public";
            continue;
        }

        if (key === "creatorId") {
            await checkNewOwner(String(courseData.creatorId), ctx);
            course.creatorId = String(courseData.creatorId);
            continue;
        }

        if (key === "audienceGroups") {
            const wanted = ((courseData as any).audienceGroups || []).slice(0, 50).map(String);
            const real: any[] = wanted.length
                ? await CommunityModel.find({ domain: ctx.subdomain._id, communityId: { $in: wanted }, deleted: false }, { communityId: 1 }).lean()
                : [];
            course.audienceGroups = real.map((c) => c.communityId);
            continue;
        }

        if (key === "featuredImageAnchor") {
            // Steps of 10 from the top (0) to the bottom (100); anything else snaps to the nearest step.
            const anchor = Number(courseData.featuredImageAnchor);
            course.featuredImageAnchor = Number.isFinite(anchor)
                ? Math.min(100, Math.max(0, Math.round(anchor / 10) * 10))
                : undefined;
            continue;
        }

        if (key === "lessonStyle") {
            course.lessonStyle = courseData.lessonStyle
                ? JSON.parse(courseData.lessonStyle as unknown as string)
                : undefined;
            continue;
        }

        if (
            key === "published" &&
            !checkPermission(ctx.user.permissions, [permissions.publishCourse])
        ) {
            throw new Error(responses.action_not_allowed);
        }

        if (key === "published" && !ctx.user.name) {
            throw new Error(responses.profile_incomplete);
        }

        course[key] = courseData[key];
    }

    course = await validateCourse(course, ctx);
    if (Object.prototype.hasOwnProperty.call(courseData, "description")) {
        for (const mediaId of mediaIdsMarkedForDeletion) {
            // A file that cannot be deleted must not stop the save (the picture would come back).
            try {
                await deleteMedia(mediaId);
            } catch (err: any) {
                console.error(`Could not delete file ${mediaId}: ${err.message}`);
            }
        }
        const descriptionWithSealedMedia =
            await replaceTempMediaWithSealedMediaInProseMirrorDoc(
                course.description || "",
            );
        course.description = JSON.stringify(descriptionWithSealedMedia);
    }
    if (
        Object.prototype.hasOwnProperty.call(courseData, "featuredImage") &&
        courseData.featuredImage
    ) {
        const featuredImage = await sealMedia(courseData.featuredImage.mediaId);
        if (featuredImage) {
            course.featuredImage = featuredImage;
        }
    }
    // Handle slug update with Page-first atomicity
    if (courseData.slug) {
        const newSlug = validateSlug(courseData.slug);
        if (newSlug !== course.slug) {
            const conflictingCourse = await CourseModel.findOne({
                domain: ctx.subdomain._id,
                slug: newSlug,
                courseId: { $ne: course.courseId },
            }).select("_id");

            if (conflictingCourse) {
                throw new Error(responses.page_id_already_exists);
            }

            try {
                await PageModel.updateOne(
                    {
                        domain: ctx.subdomain._id,
                        pageId: course.pageId,
                    },
                    { $set: { pageId: newSlug } },
                );
            } catch (err) {
                if (isDuplicateKeyError(err)) {
                    throw new Error(responses.page_id_already_exists);
                }
                throw err;
            }
            course.slug = newSlug;
            course.pageId = newSlug;
        }
    }
    try {
        course = await (course as any).save();
    } catch (err) {
        if (isDuplicateKeyError(err)) {
            throw new Error(responses.page_id_already_exists);
        }
        throw err;
    }
    await PageModel.updateOne(
        { entityId: course.courseId, domain: ctx.subdomain._id },
        { $set: { name: course.title, ...(course.creatorId !== ownerBefore ? { creatorId: course.creatorId } : {}) } },
    );
    if (course.creatorId !== ownerBefore) {
        // The rights to a lesson's file follow the lesson's own creator.
        await LessonModel.updateMany(
            { domain: ctx.subdomain._id, courseId: course.courseId, creatorId: ownerBefore },
            { $set: { creatorId: course.creatorId } },
        );
    }
    // A published product (or one whose brand changed) goes to the members of memberships that include it.
    if (
        Object.prototype.hasOwnProperty.call(courseData, "published") ||
        Object.prototype.hasOwnProperty.call(courseData, "brand")
    ) {
        const { syncAccessForCourse } = await import("@/lib/tier-access");
        await syncAccessForCourse(ctx.subdomain._id, course);
    }
    return await formatCourse(course.courseId, ctx);
};

export const deleteCourse = async (id: string, ctx: GQLContext) => {
    const course = await getCourseOrThrow(undefined, ctx, id);
    const certificateTemplate =
        await CertificateTemplateModel.findOne<CertificateTemplate | null>({
            domain: ctx.subdomain._id,
            courseId: course.courseId,
        });
    if (certificateTemplate?.signatureImage?.mediaId) {
        await deleteMedia(certificateTemplate.signatureImage.mediaId);
    }
    if (certificateTemplate?.logo?.mediaId) {
        await deleteMedia(certificateTemplate.logo.mediaId);
    }
    await CertificateTemplateModel.deleteOne({
        domain: ctx.subdomain._id,
        courseId: course.courseId,
    });
    await CertificateModel.deleteMany({
        domain: ctx.subdomain._id,
        courseId: course.courseId,
    });
    await deleteProductDetailsMedia((course as any).details).catch(
        () => undefined,
    );
    await MembershipModel.deleteMany({
        domain: ctx.subdomain._id,
        entityId: course.courseId,
        entityType: Constants.MembershipEntityType.COURSE,
    });
    await PaymentPlanModel.deleteMany({
        domain: ctx.subdomain._id,
        entityId: course.courseId,
        entityType: Constants.MembershipEntityType.COURSE,
    });
    await deleteProductsFromPaymentPlans({
        domain: ctx.subdomain._id,
        courseId: course.courseId,
    });
    await ActivityModel.deleteMany({
        domain: ctx.subdomain._id,
        $or: [
            { entityId: course.courseId },
            { "metadata.courseId": course.courseId },
        ],
    });
    await NotificationModel.deleteMany({
        domain: ctx.subdomain._id,
        $or: [
            { entityId: course.courseId },
            { "metadata.courseId": course.courseId },
        ],
    });
    await deleteProductDiscussionData({
        domain: ctx.subdomain._id,
        productId: course.courseId,
    });
    await deleteAllLessons(course.courseId, ctx);
    if (course.featuredImage) {
        try {
            await deleteMedia(course.featuredImage.mediaId);
        } catch (err) {
            error(err.message, {
                stack: err.stack,
            });
        }
    }
    if (course.description) {
        const extractedMediaIds = extractMediaIDs(course.description || "");
        for (const mediaId of Array.from(extractedMediaIds)) {
            try {
                await deleteMedia(mediaId);
            } catch (err: any) {
                console.error(`Could not delete file ${mediaId}: ${err.message}`);
            }
        }
    }
    await UserModel.updateMany(
        {
            domain: ctx.subdomain._id,
        },
        {
            $pull: {
                purchases: {
                    courseId: course.courseId,
                },
                endedPurchases: {
                    courseId: course.courseId,
                },
            },
        },
    );
    // A blog post has no page of its own.
    if (course.pageId) {
        await deletePageInternal(ctx, course.pageId);
        // A product's own page is marked "not deletable" so it cannot be removed by itself; it goes with its product.
        await PageModel.deleteOne({
            domain: ctx.subdomain._id,
            pageId: course.pageId,
            entityId: course.courseId,
        });
    }
    await CourseModel.deleteOne({
        domain: ctx.subdomain._id,
        courseId: course.courseId,
    });
    return true;
};

export const getCoursesAsAdmin = async ({
    offset,
    context,
    searchText,
    filterBy,
}: {
    offset: number;
    context: GQLContext;
    searchText?: string;
    filterBy?: Filter[];
}) => {
    checkIfAuthenticated(context);
    validateOffset(offset);
    const user = context.user;

    if (
        !checkPermission(user.permissions, [
            permissions.manageCourse,
            permissions.manageAnyCourse,
        ])
    ) {
        throw new Error(responses.action_not_allowed);
    }

    const query: Partial<Omit<InternalCourse, "type">> & {
        $text?: Record<string, unknown>;
        type?: string | { $in: string[] };
    } = {
        domain: context.subdomain._id,
    };
    if (!checkPermission(user.permissions, [permissions.manageAnyCourse])) {
        query.creatorId = user.userId;
    }

    if (filterBy) {
        query.type = { $in: filterBy };
    } else {
        query.type = { $in: [constants.media, constants.course] };
    }

    if (searchText) query.$text = { $search: searchText };

    const courses = await getPaginatedCoursesForAdmin({
        query,
        page: offset,
    });

    return courses.map(async (course) => ({
        ...course,
        customers: await MembershipModel.countDocuments({
            entityId: course.courseId,
            entityType: Constants.MembershipEntityType.COURSE,
            domain: context.subdomain._id,
        }),
        sales: (
            await getActivities({
                entityId: course.courseId,
                type: Constants.ActivityType.PURCHASED,
                duration: "lifetime",
                ctx: context,
            })
        ).count,
    }));
};

export const getCourses = async ({
    offset,
    ctx,
    tag,
    filterBy,
    ids,
}: {
    ctx: GQLContext;
    offset?: number;
    ids?: string[];
    tag?: string;
    filterBy?: Filter[];
}) => {
    const query: Record<string, unknown> = {
        published: true,
        privacy: Constants.ProductAccessType.PUBLIC,
        domain: ctx.subdomain._id,
    };

    let courses;
    if (ids) {
        query.courseId = {
            $in: ids,
        };
        courses = await CourseModel.find(query, {
            id: 1,
            title: 1,
            cost: 1,
            description: 1,
            type: 1,
            updatedAt: 1,
            slug: 1,
            featuredImage: 1,
            featuredImageAnchor: 1,
            courseId: 1,
            tags: 1,
            groups: 1,
            pageId: 1,
        });
    } else {
        validateOffset(offset);
        if (tag) {
            query.tags = tag;
        }
        if (filterBy) {
            query.type = { $in: filterBy };
        }
        courses = await CourseModel.find(query, {
            id: 1,
            title: 1,
            cost: 1,
            description: 1,
            type: 1,
            updatedAt: 1,
            slug: 1,
            featuredImage: 1,
            featuredImageAnchor: 1,
            courseId: 1,
            tags: 1,
            groups: 1,
            pageId: 1,
        })
            .sort({ updatedAt: -1 })
            .skip((offset! - 1) * itemsPerPage)
            .limit(itemsPerPage);
    }

    return courses.map(async (x) => ({
        id: x.id,
        title: x.title,
        cost: x.cost,
        description: x.description,
        type: x.type,
        updatedAt: x.updatedAt,
        slug: x.slug,
        featuredImage: x.featuredImage,
        featuredImageAnchor: x.featuredImageAnchor,
        courseId: x.courseId,
        tags: x.tags,
        groups: x.isBlog ? null : x.groups,
        pageId: x.isBlog ? undefined : x.pageId,
    }));
};

const getProductsQuery = (
    ctx: GQLContext,
    filter?: Filter[],
    tags?: string[],
    ids?: string[],
    publicView: boolean = false,
    published?: boolean,
    searchText?: string,
    brand?: string,
    kind?: string,
) => {
    const query: Record<string, unknown> = {
        domain: ctx.subdomain._id,
    };

    if (kind === "course") {
        // Courses made before kinds existed are known by their type only.
        query.$and = [
            {
                $or: [
                    { kind },
                    {
                        kind: { $in: [null, ""] },
                        type: constants.course,
                    },
                ],
            },
        ];
    } else if (kind) {
        query.kind = String(kind);
    }

    if (brand && brand.trim()) {
        // Whole-name match, ignoring capitals.
        query.brand = {
            $regex: `^${brand.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
            $options: "i",
        };
    }

    if (
        !publicView &&
        ctx.user &&
        checkPermission(ctx.user.permissions, [
            permissions.manageAnyCourse,
            permissions.manageCourse,
        ])
    ) {
        if (
            checkPermission(ctx.user.permissions, [permissions.manageAnyCourse])
        ) {
            // do nothing
        } else {
            query.creatorId = ctx.user.userId;
        }
    } else {
        query.published = true;
        query.privacy = Constants.ProductAccessType.PUBLIC;
    }

    if (filter) {
        query.type = { $in: filter };
    } else {
        query.type = { $in: [constants.media, constants.course] };
    }

    if (tags) {
        query.tags = { $in: tags };
    }

    if (ids) {
        query.courseId = {
            $in: ids,
        };
    }

    if (!publicView && typeof published === "boolean") {
        query.published = published;
    }

    if (searchText) {
        query.$text = { $search: searchText };
    }

    return query;
};

export const getProducts = async ({
    ctx,
    page = 1,
    limit = 10,
    filterBy,
    tags,
    ids,
    publicView,
    sort = -1,
    published,
    searchText,
    brand,
    kind,
}: {
    ctx: GQLContext;
    brand?: string;
    kind?: string;
    page?: number;
    limit?: number;
    filterBy?: Filter[];
    tags?: string[];
    ids?: string[];
    publicView?: boolean;
    sort?: number;
    published?: boolean;
    searchText?: string;
}): Promise<InternalCourse[]> => {
    const query = getProductsQuery(
        ctx,
        filterBy,
        tags,
        ids,
        publicView,
        published,
        searchText,
        brand,
        kind,
    );

    const courses = await CourseModel.paginatedFind(query, {
        page,
        limit,
        sort,
    });

    const hasManagePerm =
        ctx.user &&
        checkPermission(ctx.user.permissions, [
            permissions.manageAnyCourse,
            permissions.manageCourse,
        ]);

    const products: InternalCourse[] = [];

    for (const course of courses) {
        const customers =
            hasManagePerm && course.type !== constants.blog
                ? await MembershipModel.countDocuments({
                      entityId: course.courseId,
                      entityType: Constants.MembershipEntityType.COURSE,
                      domain: ctx.subdomain._id,
                      status: Constants.MembershipStatus.ACTIVE,
                  })
                : undefined;
        const sales =
            hasManagePerm && course.type !== constants.blog
                ? (
                      await getActivities({
                          entityId: course.courseId,
                          type: Constants.ActivityType.PURCHASED,
                          duration: "lifetime",
                          ctx,
                      })
                  ).count
                : undefined;
        const paymentPlans =
            course.type !== constants.blog
                ? await getPlans({
                      entityId: course.courseId,
                      entityType: Constants.MembershipEntityType.COURSE,
                      ctx,
                  })
                : undefined;
        const extendedCourse: Omit<
            InternalCourse,
            "groups" | "customers" | "sales" | "pageId"
        > & {
            groups?: Group[] | null;
            pageId?: string;
            customers?: number;
            sales: number;
            paymentPlans?: PaymentPlan[];
        } = {
            ...course,
            groups: course.type !== constants.blog ? course.groups : null,
            pageId: course.type !== constants.blog ? course.pageId : undefined,
            customers,
            sales: sales ?? 0,
            ...(paymentPlans ? { paymentPlans } : {}),
        };

        if (!hasManagePerm && (extendedCourse as any).details) {
            (extendedCourse as any).details = redactPrinting((extendedCourse as any).details);
        }
        products.push((await gatePost(extendedCourse as any, ctx)) as any);
    }

    return products;
};

export const getProductsCount = async ({
    ctx,
    filterBy,
    tags,
    ids,
    publicView,
    brand,
    kind,
}: {
    ctx: GQLContext;
    kind?: string;
    filterBy?: Filter[];
    tags?: string[];
    ids?: string[];
    publicView?: boolean;
    brand?: string;
}) => {
    const query = getProductsQuery(
        ctx,
        filterBy,
        tags,
        ids,
        publicView,
        undefined,
        undefined,
        brand,
        kind,
    );

    return await CourseModel.countDocuments(query);
};

export const addGroup = async ({
    id,
    name,
    collapsed,
    ctx,
}: {
    id: string;
    name: string;
    collapsed: boolean;
    ctx: GQLContext;
}) => {
    const course = await getCourseOrThrow(undefined, ctx, id);
    if (
        course.kind === Constants.ProductKind.DOWNLOAD &&
        course.groups?.length === 1
    ) {
        throw new Error(responses.download_course_cannot_have_groups);
    }

    const existingName = (group: Group) => group.name === name;

    if (course.groups?.some(existingName)) {
        throw new Error(responses.existing_group);
    }

    const maximumRank =
        course.groups?.reduce(
            (acc: number, value: { rank: number }) =>
                value.rank > acc ? value.rank : acc,
            0,
        ) ?? 0;

    await (course.groups as any).push({
        rank: maximumRank + 1000,
        name,
    } as Group);

    await (course as any).save();

    return await formatCourse(course.courseId, ctx);
};

export const removeGroup = async (
    id: string,
    courseId: string,
    ctx: GQLContext,
) => {
    const course = await getCourseOrThrow(undefined, ctx, courseId);
    const group = course.groups?.find((group) => group.id === id);

    if (!group) {
        return await formatCourse(course.courseId, ctx);
    }

    if (
        course.kind === Constants.ProductKind.DOWNLOAD &&
        course.groups?.length === 1
    ) {
        throw new Error(responses.download_course_last_group_cannot_be_removed);
    }

    const countOfAssociatedLessons = await LessonModel.countDocuments({
        courseId,
        groupId: group.id,
        domain: ctx.subdomain._id,
    });

    if (countOfAssociatedLessons > 0) {
        throw new Error(responses.group_not_empty);
    }

    await (course.groups as any).pull({ _id: id });
    await (course as any).save();

    await UserModel.updateMany(
        {
            domain: ctx.subdomain._id,
        },
        {
            $pull: {
                "purchases.$[elem].accessibleGroups": id,
            },
        },
        {
            arrayFilters: [{ "elem.courseId": courseId }],
        },
    );

    return await formatCourse(course.courseId, ctx);
};

export const updateGroup = async ({
    id,
    courseId,
    name,
    rank,
    collapsed,
    drip,
    ctx,
}: {
    id: string;
    courseId: string;
    name?: string;
    rank?: number;
    collapsed?: boolean;
    drip?: {
        type?: string;
        status?: boolean;
        delayInMillis?: number;
        dateInUTC?: number;
        email?: {
            content: string;
            subject: string;
        };
    };
    ctx: GQLContext;
}) => {
    const course = await getCourseOrThrow(undefined, ctx, courseId);
    const currentGroup = course.groups?.find((group) => group.id === id);
    const existingDripType = currentGroup?.drip?.type;
    const effectiveDripType = drip?.type || existingDripType;

    const $set = {};
    if (name) {
        const existingName = (group) => group.name === name && group._id !== id;

        if (course.groups?.some(existingName)) {
            throw new Error(responses.existing_group);
        }

        $set["groups.$.name"] = name;
    }

    if (rank) {
        $set["groups.$.rank"] = rank;
    }

    if (typeof collapsed === "boolean") {
        $set["groups.$.collapsed"] = collapsed;
    }

    if (drip) {
        const hasDripUpdates = Object.keys(drip).some((key) => key !== "type");

        if (!effectiveDripType && hasDripUpdates) {
            throw new Error(responses.invalid_input);
        }

        if (typeof drip.status === "boolean") {
            $set["groups.$.drip.status"] = drip.status;
        }
        if (drip.type) {
            $set["groups.$.drip.type"] = drip.type;
        }
        if (effectiveDripType === Constants.dripType[0]) {
            if (
                drip.type === Constants.dripType[0] &&
                typeof drip.delayInMillis !== "number"
            ) {
                throw new Error(
                    "Relative-date drip requires a numeric delayInMillis",
                );
            }
            if (typeof drip.delayInMillis === "number") {
                $set["groups.$.drip.delayInMillis"] =
                    drip.delayInMillis * constants.relativeDripUnitInMillis;
            }
            if (drip.type === Constants.dripType[0]) {
                $set["groups.$.drip.dateInUTC"] = null;
            } else if (typeof drip.dateInUTC === "number") {
                $set["groups.$.drip.dateInUTC"] = drip.dateInUTC;
            }
        }
        if (effectiveDripType === Constants.dripType[1]) {
            if (
                drip.type === Constants.dripType[1] &&
                typeof drip.dateInUTC !== "number"
            ) {
                throw new Error("Exact-date drip requires a numeric dateInUTC");
            }
            if (drip.type === Constants.dripType[1]) {
                $set["groups.$.drip.delayInMillis"] = null;
            } else if (typeof drip.delayInMillis === "number") {
                $set["groups.$.drip.delayInMillis"] =
                    drip.delayInMillis * constants.relativeDripUnitInMillis;
            }
            if (typeof drip.dateInUTC === "number") {
                $set["groups.$.drip.dateInUTC"] = drip.dateInUTC;
            }
        }
        if (Object.prototype.hasOwnProperty.call(drip, "email")) {
            if (drip.email) {
                if (!drip.email.content || !drip.email.subject) {
                    throw new Error(responses.invalid_drip_email);
                }
                const parsedContent: Email = JSON.parse(drip.email.content);
                verifyMandatoryTags(parsedContent.content);

                $set["groups.$.drip.email"] = {
                    content: parsedContent,
                    subject: drip.email.subject,
                    published: true,
                    delayInMillis: 0,
                };
            } else {
                $set["groups.$.drip.email"] = null;
            }
        }
    }

    return await CourseModel.findOneAndUpdate(
        {
            domain: ctx.subdomain._id,
            courseId: course.courseId,
            "groups._id": id,
        },
        { $set },
        { returnDocument: "after" },
    );
};

export const moveLesson = async ({
    courseId,
    lessonId,
    destinationGroupId,
    destinationIndex,
    ctx,
}: {
    courseId: string;
    lessonId: string;
    destinationGroupId: string;
    destinationIndex: number;
    ctx: GQLContext;
}) => {
    const course = await getCourseOrThrow(undefined, ctx, courseId);
    const lesson = await LessonModel.findOne({
        domain: ctx.subdomain._id,
        lessonId,
    });

    if (!lesson || lesson.courseId !== course.courseId) {
        throw new Error(responses.item_not_found);
    }

    // Units (sessions) are not listed in course.lessons, and parts of a unit
    // move with their unit, never on their own.
    if (lesson.parentLessonId) {
        throw new Error(responses.invalid_input);
    }
    if (
        lesson.type !== Constants.LessonType.UNIT &&
        !course.lessons?.includes(lessonId)
    ) {
        throw new Error(responses.invalid_input);
    }

    const destinationGroup = course.groups?.find(
        (group) => group.id === destinationGroupId,
    );
    if (!destinationGroup) {
        throw new Error(responses.invalid_input);
    }

    const normalizedGroups = (course.groups ?? []).map((group) => {
        const plainGroup =
            typeof (group as any).toObject === "function"
                ? (group as any).toObject()
                : { ...group };

        return {
            ...plainGroup,
            lessonsOrder: (plainGroup.lessonsOrder ?? []).filter(
                (id: string) => id !== lessonId,
            ),
        };
    });

    const destinationGroupIndex = normalizedGroups.findIndex((group: any) => {
        const groupId = group._id ?? group.id;
        return groupId === destinationGroupId;
    });
    if (destinationGroupIndex === -1) {
        throw new Error(responses.invalid_input);
    }

    const destinationLessons =
        normalizedGroups[destinationGroupIndex].lessonsOrder ?? [];
    normalizedGroups[destinationGroupIndex].lessonsOrder = destinationLessons;
    const safeDestinationIndex = Math.min(
        Math.max(destinationIndex, 0),
        destinationLessons.length,
    );
    destinationLessons.splice(safeDestinationIndex, 0, lessonId);

    await CourseModel.updateOne(
        {
            domain: ctx.subdomain._id,
            courseId: course.courseId,
        },
        {
            $set: {
                groups: normalizedGroups,
            },
        },
    );

    if (lesson.groupId !== destinationGroupId) {
        lesson.groupId = destinationGroupId;
        await lesson.save();
        if (lesson.type === Constants.LessonType.UNIT) {
            await LessonModel.updateMany(
                {
                    domain: ctx.subdomain._id,
                    parentLessonId: lessonId,
                },
                { $set: { groupId: destinationGroupId } },
            );
        }
    }

    return await formatCourse(course.courseId, ctx);
};

const GROUP_RANK_GAP = 1000;

export const reorderGroups = async ({
    courseId,
    groupIds,
    ctx,
}: {
    courseId: string;
    groupIds: string[];
    ctx: GQLContext;
}) => {
    const course = await getCourseOrThrow(undefined, ctx, courseId);
    const existingGroupIds = (course.groups ?? []).map((group) => group.id);

    if (existingGroupIds.length !== groupIds.length) {
        throw new Error(responses.invalid_input);
    }

    if (new Set(groupIds).size !== groupIds.length) {
        throw new Error(responses.invalid_input);
    }

    const existingIdSet = new Set(existingGroupIds);
    if (!groupIds.every((groupId) => existingIdSet.has(groupId))) {
        throw new Error(responses.invalid_input);
    }

    const plainGroupsById = new Map<string, any>();
    (course.groups ?? []).forEach((group) => {
        const plainGroup =
            typeof (group as any).toObject === "function"
                ? (group as any).toObject()
                : { ...group };

        plainGroupsById.set(group.id, plainGroup);
    });

    const updatedGroups = groupIds.map((groupId, index) => ({
        ...plainGroupsById.get(groupId),
        rank: (index + 1) * GROUP_RANK_GAP,
    }));

    await CourseModel.updateOne(
        {
            domain: ctx.subdomain._id,
            courseId: course.courseId,
        },
        {
            $set: {
                groups: updatedGroups,
            },
        },
    );

    return await formatCourse(course.courseId, ctx);
};

export const getMembers = async ({
    ctx,
    courseId,
    page = 1,
    limit = 10,
    status,
    searchText,
}: {
    ctx: GQLContext;
    courseId: string;
    page?: number;
    limit?: number;
    status?: MembershipStatus;
    searchText?: string;
}): Promise<
    (Pick<
        Membership,
        "userId" | "status" | "subscriptionMethod" | "subscriptionId"
    > &
        Partial<
            Pick<
                Progress,
                "completedLessons" | "createdAt" | "updatedAt" | "downloaded"
            >
        >)[]
> => {
    const course = await getCourseOrThrow(undefined, ctx, courseId);

    const query: Record<string, unknown> = {
        domain: ctx.subdomain._id,
        entityId: course.courseId,
        entityType: Constants.MembershipEntityType.COURSE,
    };

    if (status) {
        query.status = status;
    }

    const normalizedSearchText = searchText?.trim();
    if (normalizedSearchText) {
        const escapedSearchText = normalizedSearchText.replace(
            /[.*+?^${}()|[\]\\]/g,
            "\\$&",
        );
        const matchingUsers = await UserModel.find<User>({
            domain: ctx.subdomain._id,
            $or: [
                { name: { $regex: escapedSearchText, $options: "i" } },
                { email: { $regex: escapedSearchText, $options: "i" } },
            ],
        }).select("userId");
        const matchingUserIds = matchingUsers.map((user) => user.userId);

        if (!matchingUserIds.length) {
            return [];
        }

        query.userId = { $in: matchingUserIds };
    }

    const members: Membership[] = await MembershipModel.paginatedFind(
        query,
        {
            page,
            limit,
        },
    );

    return await Promise.all(
        members.map(async (member) => {
            const user = await UserModel.findOne<User>({
                domain: ctx.subdomain._id,
                userId: member.userId,
            });

            const purchase = user?.purchases.find(
                (purchase) => purchase.courseId === course.courseId,
            );

            return {
                userId: member.userId,
                status: member.status,
                subscriptionMethod: member.subscriptionMethod,
                subscriptionId: member.subscriptionId,
                completedLessons: purchase?.completedLessons,
                createdAt: purchase?.createdAt,
                updatedAt: purchase?.updatedAt,
                downloaded: purchase?.downloaded,
            };
        }),
    );
};

export const getStudents = async ({
    course,
    ctx,
    text,
}: {
    course: Pick<Course, "courseId">;
    ctx: GQLContext;
    text?: string;
}) => {
    const matchCondition = text
        ? {
              $match: {
                  "purchases.courseId": course.courseId,
                  domain: ctx.subdomain._id,
                  $or: [
                      { email: new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) },
                      { name: new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) },
                  ],
              },
          }
        : {
              $match: {
                  "purchases.courseId": course.courseId,
                  domain: ctx.subdomain._id,
              },
          };

    const result = await UserModel.aggregate([
        matchCondition,
        {
            $addFields: {
                completedLessons: {
                    $filter: {
                        input: "$purchases",
                        as: "t",
                        cond: {
                            $eq: ["$$t.courseId", course.courseId],
                        },
                    },
                },
            },
        },
        {
            $unwind: "$completedLessons",
        },
        {
            $addFields: {
                progress: "$completedLessons.completedLessons",
                signedUpOn: "$completedLessons.createdAt",
                lastAccessedOn: "$completedLessons.updatedAt",
                downloaded: "$completedLessons.downloaded",
            },
        },
        {
            $project: {
                userId: 1,
                email: 1,
                name: 1,
                progress: 1,
                signedUpOn: 1,
                lastAccessedOn: 1,
                downloaded: 1,
                avatar: 1,
            },
        },
    ]);

    return result;
};

export const getCourseCertificateTemplate = async (
    courseId: string,
    ctx: GQLContext,
) => {
    const course = await getCourseOrThrow(undefined, ctx, courseId);

    const certificateTemplate = await CertificateTemplateModel.findOne({
        domain: ctx.subdomain._id,
        courseId: course.courseId,
    });

    return certificateTemplate;
};

export const updateCourseCertificateTemplate = async ({
    courseId,
    ctx,
    title,
    subtitle,
    description,
    signatureImage,
    signatureName,
    signatureDesignation,
    logo,
}: {
    courseId: string;
    ctx: GQLContext;
    title?: string;
    subtitle?: string;
    description?: string;
    signatureImage?: Media;
    signatureName?: string;
    signatureDesignation?: string;
    logo?: Media;
}) => {
    const course = await getCourseOrThrow(undefined, ctx, courseId);

    if (signatureImage) {
        const sealedImage = await sealMedia(signatureImage.mediaId);
        if (sealedImage) {
            signatureImage = sealedImage;
        }
    }

    if (logo) {
        const sealedLogo = await sealMedia(logo.mediaId);
        if (sealedLogo) {
            logo = sealedLogo;
        }
    }

    const updatedTemplate = await CertificateTemplateModel.findOneAndUpdate(
        {
            domain: ctx.subdomain._id,
            courseId: course.courseId,
        },
        {
            title,
            subtitle,
            description,
            signatureImage,
            signatureName,
            signatureDesignation,
            logo,
        },
        { upsert: true, returnDocument: "after" },
    );
    return {
        title: updatedTemplate.title,
        subtitle: updatedTemplate.subtitle,
        description: updatedTemplate.description,
        signatureImage: updatedTemplate.signatureImage,
        signatureName: updatedTemplate.signatureName,
        signatureDesignation: updatedTemplate.signatureDesignation,
        logo: updatedTemplate.logo,
    };
};
