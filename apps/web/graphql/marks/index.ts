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
    createAssessment,
    deleteAssessment,
    getCourseActivities,
    getMarkHistory,
    getMarksOverview,
    getMarksAccess,
    getMyMarks,
    getStudentMarks,
    getStudentHeader,
    setMarks,
    updateAssessment,
} from "./logic";

const required = (type: any) => new GraphQLNonNull(type);
const list = new GraphQLList(GraphQLJSONObject);

/** The master marks repository: assessments and marks across courses. Plain JSON results. */
export default {
    queries: {
        getMarksOverview: {
            type: GraphQLJSONObject,
            resolve: (_: any, __: any, ctx: GQLContext) => getMarksOverview(ctx),
        },
        getMarkHistory: {
            type: list,
            args: {
                assessmentId: { type: required(GraphQLString) },
                userId: { type: required(GraphQLString) },
            },
            resolve: (_: any, { assessmentId, userId }: any, ctx: GQLContext) =>
                getMarkHistory(assessmentId, userId, ctx),
        },
        getCourseActivities: {
            type: list,
            args: { courseId: { type: required(GraphQLString) } },
            resolve: (_: any, { courseId }: any, ctx: GQLContext) =>
                getCourseActivities(courseId, ctx),
        },
        getMarksAccess: {
            type: GraphQLBoolean,
            resolve: (_: any, __: any, ctx: GQLContext) => getMarksAccess(ctx),
        },
        getMyMarks: {
            type: list,
            resolve: (_: any, __: any, ctx: GQLContext) => getMyMarks(ctx),
        },
        // Staff issuing a results statement for a student (released marks only, in courses they can see marks for).
        getStudentMarks: {
            type: list,
            args: { userId: { type: new GraphQLNonNull(GraphQLString) } },
            resolve: (_: any, { userId }: { userId: string }, ctx: GQLContext) => getStudentMarks(userId, ctx),
        },
        getStudentHeader: {
            type: GraphQLJSONObject,
            args: { userId: { type: new GraphQLNonNull(GraphQLString) } },
            resolve: (_: any, { userId }: { userId: string }, ctx: GQLContext) => getStudentHeader(userId, ctx),
        },
    },
    mutations: {
        createAssessment: {
            type: GraphQLJSONObject,
            args: {
                courseId: { type: required(GraphQLString) },
                title: { type: required(GraphQLString) },
                category: { type: GraphQLString },
                maxMark: { type: GraphQLFloat },
                weight: { type: GraphQLFloat },
                lessonId: { type: GraphQLString },
                dueDate: { type: GraphQLString },
            },
            resolve: (_: any, args: any, ctx: GQLContext) =>
                createAssessment({ ...args, ctx }),
        },
        updateAssessment: {
            type: GraphQLJSONObject,
            args: {
                assessmentId: { type: required(GraphQLString) },
                // JSON text of the fields to change
                fields: { type: required(GraphQLString) },
            },
            resolve: (_: any, { assessmentId, fields }: any, ctx: GQLContext) =>
                updateAssessment({ assessmentId, fieldsJson: fields, ctx }),
        },
        deleteAssessment: {
            type: GraphQLBoolean,
            args: { assessmentId: { type: required(GraphQLString) } },
            resolve: (_: any, { assessmentId }: any, ctx: GQLContext) =>
                deleteAssessment(assessmentId, ctx),
        },
        setMarks: {
            type: GraphQLJSONObject,
            args: {
                // JSON text of [{ assessmentId, userId, value?, released?, note? }]
                entries: { type: required(GraphQLString) },
                reason: { type: GraphQLString },
            },
            resolve: (_: any, { entries, reason }: any, ctx: GQLContext) =>
                setMarks(entries, reason, ctx),
        },
    },
};
