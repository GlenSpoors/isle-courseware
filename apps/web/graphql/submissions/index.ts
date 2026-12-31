import type { GraphQLNullableType } from "graphql";
import {
    GraphQLBoolean,
    GraphQLFloat,
    GraphQLList,
    GraphQLNonNull,
    GraphQLString,
} from "graphql";
import { GraphQLJSONObject } from "graphql-type-json";
import GQLContext from "@/models/GQLContext";
import {
    addCourseMentor,
    addSubmissionFeedback,
    getActivitySubmissions,
    getCourseMentors,
    getCourseSubmissions,
    getMySubmission,
    isCourseStaff,
    removeCourseMentor,
    submitActivity,
} from "./logic";

const required = <T extends GraphQLNullableType>(type: T) => new GraphQLNonNull(type);
const list = new GraphQLList(GraphQLJSONObject);

/**
 * Activities: what students hand in, feedback from mentors, and the mentors of a course.
 * Results are plain JSON objects; see logic.ts for their shape.
 */
export default {
    queries: {
        getMySubmission: {
            type: GraphQLJSONObject,
            args: { lessonId: { type: required(GraphQLString) } },
            resolve: (_: unknown, { lessonId }: { lessonId: string }, ctx: GQLContext) =>
                getMySubmission(lessonId, ctx),
        },
        getActivitySubmissions: {
            type: list,
            args: { lessonId: { type: required(GraphQLString) } },
            resolve: (_: unknown, { lessonId }: { lessonId: string }, ctx: GQLContext) =>
                getActivitySubmissions(lessonId, ctx),
        },
        getCourseSubmissions: {
            type: list,
            args: {
                courseId: { type: required(GraphQLString) },
                status: { type: GraphQLString },
            },
            resolve: (_: unknown, { courseId, status }: { courseId: string; status?: string }, ctx: GQLContext) =>
                getCourseSubmissions(courseId, status, ctx),
        },
        getCourseMentors: {
            type: list,
            args: { courseId: { type: required(GraphQLString) } },
            resolve: (_: unknown, { courseId }: { courseId: string }, ctx: GQLContext) =>
                getCourseMentors(courseId, ctx),
        },
        isCourseStaff: {
            type: GraphQLBoolean,
            args: { courseId: { type: required(GraphQLString) } },
            resolve: (_: unknown, { courseId }: { courseId: string }, ctx: GQLContext) =>
                isCourseStaff(courseId, ctx),
        },
    },
    mutations: {
        submitActivity: {
            type: GraphQLJSONObject,
            args: {
                lessonId: { type: required(GraphQLString) },
                text: { type: GraphQLString },
                // JSON text of [{ mediaId, originalFileName, mimeType, size }]
                files: { type: GraphQLString },
            },
            resolve: (_: unknown, { lessonId, text, files }: { lessonId: string; text?: string; files?: string }, ctx: GQLContext) =>
                submitActivity({ lessonId, text, filesJson: files, ctx }),
        },
        addSubmissionFeedback: {
            type: GraphQLJSONObject,
            args: {
                submissionId: { type: required(GraphQLString) },
                text: { type: GraphQLString },
                // "submitted" | "done" | "needs-work"
                status: { type: GraphQLString },
                // a mark for the activity's assessment (see the Marks page)
                mark: { type: GraphQLFloat },
            },
            resolve: (
                _: unknown,
                { submissionId, text, status, mark }: { submissionId: string; text?: string; status?: string; mark?: number | null },
                ctx: GQLContext,
            ) =>
                addSubmissionFeedback({
                    submissionId,
                    text,
                    status,
                    mark,
                    ctx,
                }),
        },
        addCourseMentor: {
            type: list,
            args: {
                courseId: { type: required(GraphQLString) },
                email: { type: required(GraphQLString) },
            },
            resolve: (_: unknown, { courseId, email }: { courseId: string; email: string }, ctx: GQLContext) =>
                addCourseMentor(courseId, email, ctx),
        },
        removeCourseMentor: {
            type: list,
            args: {
                courseId: { type: required(GraphQLString) },
                userId: { type: required(GraphQLString) },
            },
            resolve: (_: unknown, { courseId, userId }: { courseId: string; userId: string }, ctx: GQLContext) =>
                removeCourseMentor(courseId, userId, ctx),
        },
    },
};
