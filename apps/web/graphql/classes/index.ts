import {
    GraphQLBoolean,
    GraphQLList,
    GraphQLNonNull,
    GraphQLString,
} from "graphql";
import { GraphQLJSONObject } from "graphql-type-json";
import GQLContext from "@/models/GQLContext";
import {
    addAttendanceSession,
    deleteAttendanceSession,
    getClassRoster,
    getCoursePolicies,
    markAttendance,
    setAttendanceVisible,
    getMyAttendance,
    policyTemplates,
    saveCoursePolicies,
    saveEnrolment,
    saveStudentRecord,
    setStudentPhoto,
} from "./logic";

const required = (type: any) => new GraphQLNonNull(type);

/** The class page: students of a course, their records, and attendance. Plain JSON results. */
export default {
    queries: {
        // The signed-in student's own attendance (courses with meetings that have not hidden it).
        getMyAttendance: {
            type: new GraphQLList(GraphQLJSONObject),
            resolve: (_: any, __: any, ctx: GQLContext) => getMyAttendance(ctx),
        },
        getClassRoster: {
            type: GraphQLJSONObject,
            args: { courseId: { type: required(GraphQLString) } },
            resolve: (_: any, { courseId }: any, ctx: GQLContext) =>
                getClassRoster(courseId, ctx),
        },
        getCoursePolicies: {
            type: GraphQLJSONObject,
            args: { courseId: { type: required(GraphQLString) } },
            resolve: (_: any, { courseId }: any, ctx: GQLContext) =>
                getCoursePolicies(courseId, ctx),
        },
        getPolicyTemplates: {
            type: new GraphQLList(GraphQLJSONObject),
            resolve: () => policyTemplates(),
        },
    },
    mutations: {
        saveEnrolment: {
            type: GraphQLJSONObject,
            args: {
                courseId: { type: required(GraphQLString) },
                userId: { type: required(GraphQLString) },
                status: { type: GraphQLString },
                enrolledAt: { type: GraphQLString },
                startDate: { type: GraphQLString },
                endDate: { type: GraphQLString },
                statusDate: { type: GraphQLString },
                reason: { type: GraphQLString },
                notes: { type: GraphQLString },
            },
            resolve: (_: any, args: any, ctx: GQLContext) =>
                saveEnrolment({ ...args, ctx }),
        },
        setStudentPhoto: {
            type: GraphQLJSONObject,
            args: {
                courseId: { type: required(GraphQLString) },
                userId: { type: required(GraphQLString) },
                // JSON text of the picked media, or empty to clear
                media: { type: GraphQLString },
            },
            resolve: (
                _: any,
                { courseId, userId, media }: any,
                ctx: GQLContext,
            ) => setStudentPhoto(courseId, userId, media, ctx),
        },
        saveCoursePolicies: {
            type: GraphQLJSONObject,
            args: {
                courseId: { type: required(GraphQLString) },
                enabled: { type: required(GraphQLBoolean) },
                // JSON text of [{ key, title, body, visible }]
                pages: { type: required(GraphQLString) },
            },
            resolve: (
                _: any,
                { courseId, enabled, pages }: any,
                ctx: GQLContext,
            ) => saveCoursePolicies(courseId, enabled, pages, ctx),
        },
        saveStudentRecord: {
            type: GraphQLJSONObject,
            args: {
                courseId: { type: required(GraphQLString) },
                userId: { type: required(GraphQLString) },
                studentNumber: { type: GraphQLString },
                phone: { type: GraphQLString },
                notes: { type: GraphQLString },
            },
            resolve: (_: any, args: any, ctx: GQLContext) =>
                saveStudentRecord({ ...args, ctx }),
        },
        addAttendanceSession: {
            type: GraphQLJSONObject,
            args: {
                courseId: { type: required(GraphQLString) },
                title: { type: required(GraphQLString) },
                date: { type: GraphQLString },
            },
            resolve: (_: any, { courseId, title, date }: any, ctx: GQLContext) =>
                addAttendanceSession(courseId, title, date, ctx),
        },
        deleteAttendanceSession: {
            type: GraphQLBoolean,
            args: {
                courseId: { type: required(GraphQLString) },
                sessionId: { type: required(GraphQLString) },
            },
            resolve: (_: any, { courseId, sessionId }: any, ctx: GQLContext) =>
                deleteAttendanceSession(courseId, sessionId, ctx),
        },
        setAttendanceVisible: {
            type: GraphQLJSONObject,
            args: { courseId: { type: required(GraphQLString) }, visible: { type: required(GraphQLBoolean) } },
            resolve: (_: any, { courseId, visible }: any, ctx: GQLContext) => setAttendanceVisible(courseId, visible, ctx),
        },
        markAttendance: {
            type: GraphQLBoolean,
            args: {
                courseId: { type: required(GraphQLString) },
                sessionId: { type: required(GraphQLString) },
                // JSON text of [{ userId, status }]
                entries: { type: required(GraphQLString) },
            },
            resolve: (
                _: any,
                { courseId, sessionId, entries }: any,
                ctx: GQLContext,
            ) => markAttendance(courseId, sessionId, entries, ctx),
        },
    },
};
