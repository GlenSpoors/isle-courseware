import {
    GraphQLEnumType,
    GraphQLString,
    GraphQLID,
    GraphQLInputObjectType,
    GraphQLObjectType,
    GraphQLNonNull,
    GraphQLBoolean,
    GraphQLInt,
    GraphQLFloat,
    GraphQLList,
} from "graphql";
import constants from "../../config/constants";
import mediaTypes from "../media/types";
import { getMedia } from "../media/logic";
import { GraphQLJSONObject } from "graphql-type-json";

const {
    text,
    audio,
    video,
    pdf,
    quiz,
    file,
    embed,
    scorm,
    unit,
    carousel,
    activity,
    software,
    live,
} = constants;

const DESCRIPTION_REQUIRES_ENROLLMENT =
    "Should the content of this lesson be visible to only enrolled customers.";

/**
 * Every lesson can be one of the following types
 */
const lessontypeType = new GraphQLEnumType({
    name: "LessonType",
    values: {
        TEXT: { value: text },
        VIDEO: { value: video },
        AUDIO: { value: audio },
        PDF: { value: pdf },
        QUIZ: { value: quiz },
        FILE: { value: file },
        EMBED: { value: embed },
        SCORM: { value: scorm },
        UNIT: { value: unit },
        CAROUSEL: { value: carousel },
        ACTIVITY: { value: activity },
        SOFTWARE: { value: software },
        LIVE: { value: live },
    },
});

/**
 * A GraphQL type for lessons
 */
const lessonType = new GraphQLObjectType({
    name: "Lesson",
    fields: {
        lessonId: { type: new GraphQLNonNull(GraphQLString) },
        title: { type: new GraphQLNonNull(GraphQLString) },
        type: { type: new GraphQLNonNull(lessontypeType) },
        downloadable: { type: new GraphQLNonNull(GraphQLBoolean) },
        creatorId: { type: new GraphQLNonNull(GraphQLID) },
        requiresEnrollment: {
            description: DESCRIPTION_REQUIRES_ENROLLMENT,
            type: new GraphQLNonNull(GraphQLBoolean),
        },
        published: { type: GraphQLBoolean },
        courseId: { type: new GraphQLNonNull(GraphQLID) },
        content: { type: GraphQLJSONObject },
        media: {
            type: mediaTypes.mediaType,
            resolve: async (lesson, _, __, ___) => {
                const media: any = await getMedia(lesson.media);
                // A person who gets their own copy is sent to it, not to the file (lib/copies/offer).
                if (!lesson.ownFile || !media) return media;
                return {
                    ...(media.toObject?.() ?? media),
                    file: lesson.ownFile,
                };
            },
        },
        prevLesson: { type: GraphQLString },
        // Its words are left out because this person's copy of them can't be made just now (lib/copies/offer).
        notReady: { type: GraphQLBoolean },
        nextLesson: { type: GraphQLString },
        parentLessonId: { type: GraphQLString },
        style: { type: GraphQLJSONObject },
        activity: { type: GraphQLJSONObject },
        transcript: { type: GraphQLString },
    },
});

/**
 * A GraphQL type for representing meta infomation regarding a lesson
 */
const lessonMetaType = new GraphQLObjectType({
    name: "LessonMeta",
    fields: {
        id: { type: new GraphQLNonNull(GraphQLID) },
        lessonId: { type: new GraphQLNonNull(GraphQLString) },
        type: { type: new GraphQLNonNull(lessontypeType) },
        title: { type: new GraphQLNonNull(GraphQLString) },
        requiresEnrollment: {
            description: DESCRIPTION_REQUIRES_ENROLLMENT,
            type: new GraphQLNonNull(GraphQLBoolean),
        },
        published: { type: GraphQLBoolean },
        courseId: { type: new GraphQLNonNull(GraphQLID) },
        groupId: { type: new GraphQLNonNull(GraphQLID) },
        // For a unit: the lessonIds of its parts, in order.
        parts: {
            type: new GraphQLList(GraphQLString),
            resolve: (lesson) =>
                lesson.type === unit
                    ? ((lesson.content as { parts?: string[] })?.parts ?? [])
                    : null,
        },
    },
});

/**
 * A GraphQL type for taking input for creating a lesson
 */
const lessonInputType = new GraphQLInputObjectType({
    name: "LessonInput",
    fields: {
        title: { type: new GraphQLNonNull(GraphQLString) },
        type: { type: new GraphQLNonNull(lessontypeType) },
        courseId: { type: new GraphQLNonNull(GraphQLID) },
        requiresEnrollment: {
            description: DESCRIPTION_REQUIRES_ENROLLMENT,
            type: new GraphQLNonNull(GraphQLBoolean),
        },
        content: { type: GraphQLString },
        // media: { type: mediaTypes.mediaInputType },
        downloadable: { type: GraphQLBoolean },
        groupId: { type: new GraphQLNonNull(GraphQLID) },
        published: { type: GraphQLBoolean },
        // Create this lesson as a part of the given unit.
        parentLessonId: { type: GraphQLString },
        // JSON text of ActivitySettings.
        activity: { type: GraphQLString },
        transcript: { type: GraphQLString },
    },
});

/**
 * A GraphQL type for taking input for updating a course.
 */
const lessonUpdateType = new GraphQLInputObjectType({
    name: "LessonUpdateInput",
    fields: {
        id: { type: new GraphQLNonNull(GraphQLID) },
        title: { type: GraphQLString },
        content: { type: GraphQLString },
        media: { type: mediaTypes.mediaInputType },
        downloadable: { type: GraphQLBoolean },
        requiresEnrollment: {
            description: DESCRIPTION_REQUIRES_ENROLLMENT,
            type: GraphQLBoolean,
        },
        published: { type: GraphQLBoolean },
        // JSON text of a LessonStyle.
        style: { type: GraphQLString },
        // JSON text of ActivitySettings.
        activity: { type: GraphQLString },
        transcript: { type: GraphQLString },
    },
});

const evaluationResult = new GraphQLObjectType({
    name: "EvaluationResult",
    fields: {
        pass: { type: new GraphQLNonNull(GraphQLBoolean) },
        score: { type: GraphQLFloat },
        requiresPassingGrade: { type: new GraphQLNonNull(GraphQLBoolean) },
        passingGrade: { type: GraphQLInt },
    },
});

const quizResult = new GraphQLObjectType({
    name: "QuizResult",
    fields: {
        attempts: { type: new GraphQLNonNull(GraphQLInt) },
        bestScore: { type: new GraphQLNonNull(GraphQLFloat) },
        pass: { type: new GraphQLNonNull(GraphQLBoolean) },
    },
});

const quizStudentResult = new GraphQLObjectType({
    name: "QuizStudentResult",
    fields: {
        userId: { type: new GraphQLNonNull(GraphQLString) },
        name: { type: new GraphQLNonNull(GraphQLString) },
        email: { type: new GraphQLNonNull(GraphQLString) },
        attempts: { type: new GraphQLNonNull(GraphQLInt) },
        bestScore: { type: new GraphQLNonNull(GraphQLFloat) },
        latestScore: { type: new GraphQLNonNull(GraphQLFloat) },
        pass: { type: new GraphQLNonNull(GraphQLBoolean) },
        lastAt: { type: new GraphQLNonNull(GraphQLString) },
    },
});

export default {
    lessontypeType,
    lessonType,
    lessonInputType,
    lessonUpdateType,
    lessonMetaType,
    evaluationResult,
    quizResult,
    quizStudentResult,
};
