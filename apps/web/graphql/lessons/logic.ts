/**
 * Business logic for managing lessons
 */
import LessonModel, { Lesson } from "../../models/Lesson";
import { responses } from "../../config/strings";
import {
    checkIfAuthenticated,
    checkOwnershipWithoutModel,
} from "../../lib/graphql";
import CourseModel from "../../models/Course";
import {
    evaluateLessonResult,
    getPrevNextCursor,
    isPartOfDripGroup,
    lessonValidator,
    removeCorrectAnswersProp,
} from "./helpers";
import constants from "../../config/constants";
import GQLContext from "../../models/GQLContext";
import { deleteMedia, sealMedia } from "../../services/medialit";
import { recordProgress } from "../users/logic";
import {
    Constants,
    Media,
    Progress,
    Quiz,
    ScormContent,
    User,
} from "@courselit/common-models";
import TrackPlayModel from "@/models/TrackPlay";
import LessonEvaluation from "../../models/LessonEvaluation";
import { checkPermission, extractMediaIDs } from "@courselit/utils";
import { recordActivity } from "../../lib/record-activity";
import { InternalCourse } from "@courselit/orm-models";
import CertificateModel from "../../models/Certificate";
import { error } from "@/services/logger";
import getDeletedMediaIds from "@/lib/get-deleted-media-ids";
import { deleteCarouselMedia, prepareCarouselContent } from "@/lib/carousel";
import { sanitizeLiveContent } from "@/lib/live";
import {
    deleteSoftwareMedia,
    prepareSoftwareContent,
    resolveSoftwareContent,
} from "@/lib/software";
import ActivityModel from "@/models/Activity";
import UserModel from "../../models/User";
import { replaceTempMediaWithSealedMediaInProseMirrorDoc } from "@/lib/replace-temp-media-with-sealed-media-in-prosemirror-doc";
import { canManageCourseInContext } from "../courses/permissions";

const { permissions, quiz, scorm } = constants;

async function canManageLessonCourse(lesson: Lesson, ctx: GQLContext) {
    if (!ctx.user) {
        return false;
    }

    const course = await CourseModel.findOne({
        courseId: lesson.courseId,
        domain: ctx.subdomain._id,
    }).select("creatorId");

    return course ? canManageCourseInContext(course, ctx) : false;
}

export const canViewUnpublished = (ctx: GQLContext, entity: any): boolean => {
    return (
        !!ctx.user &&
        (checkPermission(ctx.user.permissions, [permissions.manageAnyCourse]) ||
            checkOwnershipWithoutModel(entity, ctx))
    );
};

export const getLessonOrThrow = async (
    id: string,
    ctx: GQLContext,
    options?: { courseId?: string },
): Promise<Lesson> => {
    checkIfAuthenticated(ctx);

    const query: Record<string, unknown> = {
        lessonId: id,
        domain: ctx.subdomain._id,
    };
    if (options?.courseId) {
        query.courseId = options.courseId;
    }

    const lesson = await LessonModel.findOne(query);

    if (!lesson) {
        throw new Error(responses.item_not_found);
    }

    if (!checkPermission(ctx.user.permissions, [permissions.manageAnyCourse])) {
        if (!checkOwnershipWithoutModel(lesson, ctx)) {
            throw new Error(responses.item_not_found);
        } else {
            if (
                !checkPermission(ctx.user.permissions, [
                    permissions.manageCourse,
                ])
            ) {
                throw new Error(responses.action_not_allowed);
            }
        }
    }

    return lesson;
};

export const getLesson = async (id: string, ctx: GQLContext) => {
    return await getLessonOrThrow(id, ctx);
};

export const getLessonDetails = async (
    id: string,
    ctx: GQLContext,
    courseId?: string,
    preview: boolean = false,
) => {
    const query: any = {
        lessonId: id,
        domain: ctx.subdomain._id,
    };
    if (courseId) {
        query.courseId = courseId;
    }
    const lesson = await LessonModel.findOne(query);

    if (!lesson) {
        throw new Error(responses.item_not_found);
    }

    const isPreview = preview && (await canManageLessonCourse(lesson, ctx));

    // A course's mentors can open its lessons to see and answer what students hand in.
    const isMentor =
        !!ctx.user &&
        !!(await CourseModel.exists({
            courseId: lesson.courseId,
            domain: ctx.subdomain._id,
            mentors: ctx.user.userId,
        }));

    if (!lesson.published && !isPreview) {
        throw new Error(responses.item_not_found);
    }

    if (
        !isPreview &&
        !isMentor &&
        lesson.requiresEnrollment &&
        (!ctx.user ||
            !ctx.user.purchases.some(
                (purchase: Progress) => purchase.courseId === lesson.courseId,
            ))
    ) {
        throw new Error(responses.not_enrolled);
    }

    if (
        !isPreview &&
        !isMentor &&
        (await isPartOfDripGroup(lesson, ctx.subdomain._id))
    ) {
        if (!ctx.user) {
            throw new Error(responses.drip_not_released);
        }

        const userProgress = ctx.user.purchases.find(
            (x) => x.courseId === lesson.courseId,
        );
        if (
            !userProgress ||
            userProgress.accessibleGroups.indexOf(lesson.groupId) === -1
        ) {
            throw new Error(responses.drip_not_released);
        }
    }

    const { prevLesson, nextLesson } = await getPrevNextCursor(
        lesson.courseId,
        ctx.subdomain._id,
        lesson.lessonId,
        !isPreview,
    );
    lesson.prevLesson = lesson.parentLessonId ? "" : prevLesson;
    lesson.nextLesson = lesson.parentLessonId ? "" : nextLesson;

    if (lesson.type === quiz) {
        return removeCorrectAnswersProp(lesson);
    }

    // Everything above has checked this person may see the lesson, so a private
    // software file can now be given a short-lived link.
    if (lesson.type === Constants.LessonType.SOFTWARE) {
        lesson.content = (await resolveSoftwareContent(
            lesson.content,
            ctx.user?.userId,
        )) as any;
    }

    return lesson;
};

export type LessonWithStringContent = Omit<Lesson, "content"> & {
    content: string;
};

async function sealLessonMedia(media?: Partial<Media> | null) {
    if (!media?.mediaId) {
        return undefined;
    }

    const sealedMedia = await sealMedia(media.mediaId);
    if (!sealedMedia) {
        return media as Media;
    }

    delete sealedMedia.file;
    return sealedMedia;
}

export const createLesson = async (
    lessonData: LessonWithStringContent,
    ctx: GQLContext,
) => {
    checkIfAuthenticated(ctx);
    if (!checkPermission(ctx.user.permissions, [permissions.manageCourse])) {
        throw new Error(responses.action_not_allowed);
    }

    lessonValidator(lessonData);

    try {
        const course: InternalCourse | null = await CourseModel.findOne({
            courseId: lessonData.courseId,
            domain: ctx.subdomain._id,
        });
        if (!course) throw new Error(responses.item_not_found);
        if (course.isBlog) throw new Error(responses.cannot_add_to_blogs); // TODO: refactor this

        const group = course.groups?.find(
            (group) => (group as any)._id === lessonData.groupId,
        );
        if (!group) {
            throw new Error(responses.group_not_found);
        }

        // A part belongs to a unit: it lives in the unit's group and is ordered by
        // the unit's content.parts, not by the group's lessonsOrder.
        let parentUnit: any = null;
        if (lessonData.parentLessonId) {
            parentUnit = await LessonModel.findOne({
                lessonId: lessonData.parentLessonId,
                courseId: course.courseId,
                domain: ctx.subdomain._id,
            });
            if (!parentUnit || parentUnit.type !== Constants.LessonType.UNIT) {
                throw new Error(responses.item_not_found);
            }
            if (lessonData.type === Constants.LessonType.UNIT) {
                throw new Error(responses.action_not_allowed);
            }
            lessonData.groupId = parentUnit.groupId;
        }

        const lesson = await LessonModel.create({
            domain: ctx.subdomain._id,
            title: lessonData.title,
            type: lessonData.type,
            content:
                lessonData.type === Constants.LessonType.CAROUSEL
                    ? await prepareCarouselContent(lessonData.content || "")
                    : lessonData.type === Constants.LessonType.SOFTWARE
                      ? await prepareSoftwareContent(lessonData.content || "", undefined, ctx.subdomain._id)
                      : lessonData.type === Constants.LessonType.LIVE
                        ? sanitizeLiveContent(lessonData.content || "")
                        : await replaceTempMediaWithSealedMediaInProseMirrorDoc(
                          lessonData.content || "",
                      ),
            media: await sealLessonMedia(lessonData.media),
            downloadable: lessonData.downloadable,
            creatorId: ctx.user.userId,
            courseId: course.courseId,
            groupId: lessonData.groupId,
            requiresEnrollment: lessonData.requiresEnrollment,
            published: lessonData.published || false,
            ...(parentUnit ? { parentLessonId: parentUnit.lessonId } : {}),
            ...(lessonData.transcript
                ? { transcript: lessonData.transcript }
                : {}),
            ...(lessonData.activity
                ? { activity: JSON.parse(lessonData.activity as string) }
                : {}),
        });

        // Units are containers: they are not counted as lessons for progress.
        if (lesson.type !== Constants.LessonType.UNIT) {
            course.lessons.push(lesson.lessonId);
        }
        if (parentUnit) {
            const parts: string[] = (parentUnit.content as any)?.parts ?? [];
            parentUnit.content = { parts: [...parts, lesson.lessonId] };
            parentUnit.markModified("content");
            await parentUnit.save();
        } else {
            group.lessonsOrder.push(lesson.lessonId);
        }
        await (course as any).save();

        return lesson;
    } catch (err: any) {
        throw new Error(err.message);
    }
};

export const updateLesson = async (
    lessonData: Pick<
        LessonWithStringContent,
        | "title"
        | "content"
        | "media"
        | "downloadable"
        | "requiresEnrollment"
        | "published"
        | "type"
        | "style"
        | "activity"
        | "transcript"
    > & { id: string; lessonId: string },
    ctx: GQLContext,
) => {
    let lesson = await getLessonOrThrow(lessonData.id, ctx);
    lessonData.lessonId = lessonData.id;
    delete (lessonData as any).id;

    lessonData.type = lesson.type;

    const contentUpdated = Object.prototype.hasOwnProperty.call(
        lessonData,
        "content",
    );

    // Build the complete lesson state for validation by merging existing + update data.
    // The validator expects content as a string.
    const completeLessonData: LessonWithStringContent = {
        id: lesson.id,
        domain: lesson.domain,
        lessonId: lesson.lessonId,
        creatorId: lesson.creatorId,
        courseId: lesson.courseId,
        groupId: lesson.groupId,
        title: lessonData.title ?? lesson.title,
        content: contentUpdated
            ? lessonData.content!
            : JSON.stringify(lesson.content || ""),
        media: lessonData.media ?? lesson.media,
        downloadable: lessonData.downloadable ?? lesson.downloadable,
        requiresEnrollment:
            lessonData.requiresEnrollment ?? lesson.requiresEnrollment,
        published: lessonData.published ?? lesson.published,
        type: lessonData.type,
    };

    lessonValidator(completeLessonData);

    // Now apply the partial updates to the lesson document
    const contentMediaIdsMarkedForDeletion: string[] = [];
    // (A carousel cleans up its own files in prepareCarouselContent.)
    if (
        contentUpdated &&
        lesson.type !== Constants.LessonType.CAROUSEL &&
        lesson.type !== Constants.LessonType.SOFTWARE &&
        lesson.type !== Constants.LessonType.LIVE
    ) {
        const nextContent = (lessonData.content ?? "") as string;
        contentMediaIdsMarkedForDeletion.push(
            ...getDeletedMediaIds(
                JSON.stringify(lesson.content || ""),
                nextContent,
            ),
        );
    }

    for (const key of Object.keys(lessonData)) {
        if (key === "content") {
            lesson.content =
                lessonData.type === Constants.LessonType.CAROUSEL
                    ? await prepareCarouselContent(
                          lessonData.content,
                          lesson.content,
                      )
                    : lessonData.type === Constants.LessonType.SOFTWARE
                    ? await prepareSoftwareContent(
                          lessonData.content,
                          lesson.content,
                          ctx.subdomain._id,
                      )
                    : lessonData.type === Constants.LessonType.LIVE
                    ? sanitizeLiveContent(lessonData.content || "")
                    : lessonData.type === Constants.LessonType.TEXT ||
                        lessonData.type === Constants.LessonType.ACTIVITY
                    ? await replaceTempMediaWithSealedMediaInProseMirrorDoc(
                          lessonData.content || "",
                      )
                    : JSON.parse(lessonData.content);
        } else if (key === "activity") {
            lesson.activity = lessonData.activity
                ? JSON.parse(lessonData.activity as unknown as string)
                : undefined;
        } else if (key === "style") {
            lesson.style = lessonData.style
                ? JSON.parse(lessonData.style as unknown as string)
                : undefined;
        } else if (key === "media" && lessonData.media) {
            lesson.media = await sealLessonMedia(lessonData.media);
        } else if (key !== "lessonId" && key !== "id") {
            lesson[key] = lessonData[key];
        }
    }
    for (const mediaId of contentMediaIdsMarkedForDeletion) {
        // A file that cannot be deleted (already gone, or the file service is down) must not stop the save: the
        // picture would come back and could never be taken out.
        try {
            await deleteMedia(mediaId);
        } catch (err: any) {
            console.error(`Could not delete file ${mediaId}: ${err.message}`);
        }
    }

    lesson = await (lesson as any).save();
    return lesson;
};

export const deleteLesson = async (id: string, ctx: GQLContext) => {
    const lesson = await getLessonOrThrow(id, ctx);

    // Deleting a unit deletes its parts; deleting a part takes it out of its unit.
    if (lesson.type === Constants.LessonType.UNIT) {
        const parts: string[] = (lesson.content as any)?.parts ?? [];
        for (const partId of parts) {
            await deleteLesson(partId, ctx);
        }
    }
    if (lesson.parentLessonId) {
        const parent: any = await LessonModel.findOne({
            lessonId: lesson.parentLessonId,
            domain: ctx.subdomain._id,
        });
        if (parent) {
            parent.content = {
                parts: ((parent.content as any)?.parts ?? []).filter(
                    (partId: string) => partId !== lesson.lessonId,
                ),
            };
            parent.markModified("content");
            await parent.save();
        }
    }

    try {
        const cleanupTasks: Promise<any>[] = [];

        if (lesson.media?.mediaId) {
            cleanupTasks.push(deleteMedia(lesson.media.mediaId));
        }

        if (lesson.type === Constants.LessonType.CAROUSEL) {
            cleanupTasks.push(deleteCarouselMedia(lesson.content));
        }

        if (lesson.type === Constants.LessonType.SOFTWARE) {
            cleanupTasks.push(deleteSoftwareMedia(lesson.content));
        }

        if (
            (lesson.type === Constants.LessonType.TEXT ||
                lesson.type === Constants.LessonType.ACTIVITY) &&
            lesson.content
        ) {
            const extractedMediaIds = extractMediaIDs(
                JSON.stringify(lesson.content),
            );
            for (const mediaId of Array.from(extractedMediaIds)) {
                cleanupTasks.push(deleteMedia(mediaId));
            }
        }

        if (
            lesson.type === Constants.LessonType.SCORM &&
            lesson.content &&
            (lesson.content as ScormContent).mediaId
        ) {
            cleanupTasks.push(
                deleteMedia((lesson.content as ScormContent).mediaId!),
            );
        }

        cleanupTasks.push(
            LessonEvaluation.deleteMany({
                domain: ctx.subdomain._id,
                lessonId: lesson.lessonId,
            }),
        );
        cleanupTasks.push(
            TrackPlayModel.deleteMany({
                domain: ctx.subdomain._id,
                lessonId: lesson.lessonId,
            }),
        );
        cleanupTasks.push(
            ActivityModel.deleteMany({
                domain: ctx.subdomain._id,
                entityId: lesson.lessonId,
            }),
        );
        cleanupTasks.push(
            LessonModel.deleteOne({
                _id: lesson.id,
                domain: ctx.subdomain._id,
            }),
        );

        await Promise.all(cleanupTasks);

        const courseUpdateResult = await CourseModel.updateOne(
            {
                domain: ctx.subdomain._id,
                lessons: lesson.lessonId,
            },
            {
                $pull: { lessons: lesson.lessonId },
            },
        );

        // Units are not listed in course.lessons, so there is nothing to pull.
        if (
            courseUpdateResult.matchedCount === 0 &&
            lesson.type !== Constants.LessonType.UNIT
        ) {
            return false;
        }

        return true;
    } catch (err: any) {
        throw new Error(err.message);
    }
};

export const getAllLessons = async (
    course: InternalCourse,
    ctx: GQLContext,
    forcePublishedOnly: boolean = false,
) => {
    const canViewUnpublishedLessons =
        !forcePublishedOnly && canViewUnpublished(ctx, course);

    const query: Record<string, unknown> = {
        courseId: course.courseId,
        domain: ctx.subdomain._id,
        parentLessonId: { $exists: false },
    };

    if (!canViewUnpublishedLessons) {
        query.published = true;
    }

    const lessons = await LessonModel.find(query, {
        id: 1,
        lessonId: 1,
        type: 1,
        title: 1,
        requiresEnrollment: 1,
        courseId: 1,
        groupId: 1,
        published: 1,
        // Only read to list a unit's parts (see LessonMeta.parts); never returned.
        content: 1,
    });

    return lessons;
};

export const deleteAllLessons = async (courseId: string, ctx: GQLContext) => {
    // Top-level lessons only: deleting a unit deletes its parts.
    const allLessons = await LessonModel.find({
        domain: ctx.subdomain._id,
        courseId,
        parentLessonId: { $exists: false },
    });
    for (const lesson of allLessons) {
        await deleteLesson(lesson.lessonId, ctx);
    }
};

export const markLessonCompleted = async (
    lessonId: string,
    ctx: GQLContext,
) => {
    checkIfAuthenticated(ctx);

    const lesson = await LessonModel.findOne({
        domain: ctx.subdomain._id,
        lessonId,
    });
    if (!lesson || !lesson.published) {
        throw new Error(responses.item_not_found);
    }

    const enrolledItemIndex = ctx.user.purchases.findIndex(
        (progress: Progress) => progress.courseId === lesson.courseId,
    );

    if (enrolledItemIndex === -1) {
        throw new Error(responses.not_enrolled);
    }

    if (await isPartOfDripGroup(lesson, ctx.subdomain._id)) {
        const groupIsNotInAccessibleGroups =
            ctx.user.purchases[enrolledItemIndex].accessibleGroups.indexOf(
                lesson.groupId,
            ) === -1;
        if (groupIsNotInAccessibleGroups) {
            throw new Error(responses.drip_not_released);
        }
    }

    if (lesson.type === quiz) {
        const lessonEvaluations = await LessonEvaluation.countDocuments({
            pass: true,
            lessonId: lesson.lessonId,
            userId: ctx.user.userId,
            domain: ctx.subdomain._id,
        });
        if (lessonEvaluations === 0) {
            throw new Error(responses.need_to_pass);
        }
    }

    // Check SCORM completion status
    if (lesson.type === scorm) {
        // Re-fetch user using .lean() to get a plain JS object.
        const freshUser: any = await UserModel.findById(ctx.user._id).lean();
        const purchase = freshUser?.purchases?.[enrolledItemIndex];
        const lessonData = (purchase as any)?.scormData?.lessons?.[lessonId];

        let isCompleted = false;

        if (lessonData?.cmi) {
            // SCORM 1.2
            const status12 = lessonData.cmi.core?.lesson_status;
            // SCORM 2004
            const completion2004 = lessonData.cmi.completion_status;
            const success2004 = lessonData.cmi.success_status;

            isCompleted =
                status12 === "completed" ||
                status12 === "passed" ||
                completion2004 === "completed" ||
                success2004 === "passed";

            // Fallback: Allow completion if user has interacted (saved data exists)
            if (!isCompleted) {
                const hasData =
                    !!lessonData.cmi.suspend_data ||
                    !!lessonData.cmi.core?.session_time ||
                    !!lessonData.cmi.core?.exit;
                if (hasData) {
                    isCompleted = true;
                }
            }
        }

        if (!isCompleted) {
            throw new Error("Please complete the SCORM content first");
        }
    }

    await recordProgress({
        lessonId,
        courseId: lesson.courseId,
        user: ctx.user as unknown as User,
    });

    await recordActivity({
        domain: ctx.subdomain._id,
        userId: ctx.user.userId,
        type: Constants.ActivityType.LESSON_COMPLETED,
        entityId: lesson.lessonId,
        metadata: {
            courseId: lesson.courseId,
        },
    });

    await checkAndRecordCourseCompletion(lesson.courseId, ctx);

    return true;
};

const checkAndRecordCourseCompletion = async (
    courseId: string,
    ctx: GQLContext,
) => {
    const course = await CourseModel.findOne({
        domain: ctx.subdomain._id,
        courseId,
    });
    if (!course) {
        throw new Error(responses.item_not_found);
    }

    const publishedLessons = await LessonModel.find(
        {
            courseId: course.courseId,
            domain: ctx.subdomain._id,
            published: true,
        },
        {
            lessonId: 1,
            type: 1,
            parentLessonId: 1,
        },
    );
    // Sessions are containers, and a part of a hidden session cannot be reached.
    const publishedUnits = new Set(
        publishedLessons
            .filter((lesson) => lesson.type === Constants.LessonType.UNIT)
            .map((lesson) => lesson.lessonId),
    );
    const publishedLessonIds = publishedLessons
        .filter(
            (lesson) =>
                lesson.type !== Constants.LessonType.UNIT &&
                (!lesson.parentLessonId ||
                    publishedUnits.has(lesson.parentLessonId)),
        )
        .map((lesson) => lesson.lessonId);
    if (publishedLessonIds.length === 0) {
        return false;
    }

    const progress = ctx.user.purchases.find(
        (purchase: Progress) => purchase.courseId === course.courseId,
    );
    if (!progress) {
        return false;
    }

    const completedLessons = new Set(progress.completedLessons);
    const isCourseCompleted = publishedLessonIds.every((lessonId) =>
        completedLessons.has(lessonId),
    );

    if (!isCourseCompleted) {
        return false;
    }

    await recordActivity({
        domain: ctx.subdomain._id,
        userId: ctx.user.userId,
        type: Constants.ActivityType.COURSE_COMPLETED,
        entityId: courseId,
    });

    if (course.certificate) {
        await issueCertificate(course, ctx);
    }

    return true;
};

const issueCertificate = async (
    course: InternalCourse,
    ctx: GQLContext,
): Promise<void> => {
    const existingCertificate = await CertificateModel.findOne({
        domain: ctx.subdomain._id,
        courseId: course.courseId,
        userId: ctx.user.userId,
    });
    const certificate =
        existingCertificate ??
        (await CertificateModel.create({
            domain: ctx.subdomain._id,
            courseId: course.courseId,
            userId: ctx.user.userId,
        }));

    const enrolledItemIndex = ctx.user.purchases.findIndex(
        (progress: Progress) => progress.courseId === course.courseId,
    );

    if (enrolledItemIndex === -1) {
        error(
            `Error in issuing certificate due to course not found in user's purchases`,
            {
                courseId: course.courseId,
                userId: ctx.user.userId,
            },
        );
        return;
    }

    ctx.user.purchases[enrolledItemIndex].certificateId =
        certificate.certificateId;
    await (ctx.user as any).save();

    if (existingCertificate) {
        return;
    }

    await recordActivity({
        domain: ctx.subdomain._id,
        userId: ctx.user.userId,
        type: Constants.ActivityType.CERTIFICATE_ISSUED,
        entityId: course.courseId,
    });
};

export const evaluateLesson = async (
    lessonId: string,
    answers: { answers: number[][] },
    ctx: GQLContext,
) => {
    checkIfAuthenticated(ctx);

    const lesson = await LessonModel.findOne({
        domain: ctx.subdomain._id,
        lessonId,
    });
    if (!lesson || !lesson.published) {
        throw new Error(responses.item_not_found);
    }

    const enrolledItemIndex = ctx.user.purchases.findIndex(
        (progress: Progress) => progress.courseId === lesson.courseId,
    );

    if (enrolledItemIndex === -1) {
        throw new Error(responses.not_enrolled);
    }

    if (await isPartOfDripGroup(lesson, ctx.subdomain._id)) {
        const groupIsNotInAccessibleGroups =
            ctx.user.purchases[enrolledItemIndex].accessibleGroups.indexOf(
                lesson.groupId,
            ) === -1;
        if (groupIsNotInAccessibleGroups) {
            throw new Error(responses.drip_not_released);
        }
    }

    if (lesson.type !== quiz) {
        throw new Error(responses.cannot_be_evaluated);
    }

    if (!answers.answers || !answers.answers.length) {
        throw new Error(responses.answers_missing);
    }

    const { pass, score } = evaluateLessonResult(
        lesson.content as Quiz,
        answers.answers,
    );

    await LessonEvaluation.create({
        domain: ctx.subdomain._id,
        lessonId: lesson.lessonId,
        userId: ctx.user.userId,
        pass,
        score,
        requiresPassingGrade: (lesson.content as Quiz).requiresPassingGrade,
        passingGrade: (lesson.content as Quiz).passingGrade,
    });

    return {
        pass,
        score,
        requiresPassingGrade: (lesson.content as Quiz).requiresPassingGrade,
        passingGrade: (lesson.content as Quiz).passingGrade,
    };
};

/**
 * Gives a certificate to someone who had already finished: certificates switched on
 * afterwards, or the last unfinished lesson removed. Returns its id, or "".
 */
export const claimCertificate = async (courseId: string, ctx: GQLContext) => {
    checkIfAuthenticated(ctx);

    const purchase = () =>
        ctx.user.purchases.find(
            (progress: Progress) => progress.courseId === courseId,
        );
    if (!purchase()) {
        return "";
    }
    if (purchase()!.certificateId) {
        return purchase()!.certificateId;
    }
    const course = await CourseModel.findOne({
        domain: ctx.subdomain._id,
        courseId,
        certificate: true,
    });
    if (!course || !purchase()!.completedLessons.length) {
        return "";
    }
    await checkAndRecordCourseCompletion(courseId, ctx);
    return purchase()!.certificateId ?? "";
};

/** The signed-in person's own attempts at a quiz. */
export const getMyQuizResult = async (lessonId: string, ctx: GQLContext) => {
    checkIfAuthenticated(ctx);

    const attempts: any[] = await LessonEvaluation.find({
        domain: ctx.subdomain._id,
        lessonId,
        userId: ctx.user.userId,
    }).lean();
    if (!attempts.length) {
        return null;
    }
    return {
        attempts: attempts.length,
        bestScore: Math.max(...attempts.map((a) => a.score ?? 0)),
        pass: attempts.some((a) => a.pass),
    };
};

/** Everyone's attempts at a quiz, for those who run or mentor the course. */
export const getQuizResults = async (lessonId: string, ctx: GQLContext) => {
    checkIfAuthenticated(ctx);

    const lesson = await LessonModel.findOne({
        domain: ctx.subdomain._id,
        lessonId,
    });
    if (!lesson || lesson.type !== quiz) {
        throw new Error(responses.item_not_found);
    }
    const mentors = await CourseModel.exists({
        courseId: lesson.courseId,
        domain: ctx.subdomain._id,
        mentors: ctx.user.userId,
    });
    if (!mentors && !(await canManageLessonCourse(lesson, ctx))) {
        throw new Error(responses.action_not_allowed);
    }

    // Oldest first, so the last one seen for a person is their latest.
    const attempts: any[] = await LessonEvaluation.find({
        domain: ctx.subdomain._id,
        lessonId,
    })
        .sort({ _id: 1 })
        .lean();
    const byUser = new Map<string, any[]>();
    for (const attempt of attempts) {
        byUser.set(attempt.userId, [
            ...(byUser.get(attempt.userId) ?? []),
            attempt,
        ]);
    }
    const people: any[] = await UserModel.find(
        {
            domain: ctx.subdomain._id,
            userId: { $in: Array.from(byUser.keys()) },
        },
        { userId: 1, name: 1, email: 1 },
    ).lean();

    return people
        .map((person) => {
            const mine = byUser.get(person.userId)!;
            return {
                userId: person.userId,
                name: person.name || "",
                email: person.email,
                attempts: mine.length,
                bestScore: Math.max(...mine.map((a) => a.score ?? 0)),
                latestScore: mine[mine.length - 1].score ?? 0,
                pass: mine.some((a) => a.pass),
                lastAt: mine[mine.length - 1]._id
                    .getTimestamp()
                    .toISOString(),
            };
        })
        .sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
};
