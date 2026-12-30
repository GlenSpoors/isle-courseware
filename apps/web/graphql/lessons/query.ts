import {
    GraphQLBoolean,
    GraphQLNonNull,
    GraphQLID,
    GraphQLString,
    GraphQLList,
} from "graphql";
import types from "./types";
import {
    getLesson,
    getLessonDetails,
    getMyQuizResult,
    getQuizResults,
} from "./logic";
import GQLContext from "../../models/GQLContext";
import { noteLessonOpened } from "../../lib/access-records";
import { offerPersonalCopy } from "../../lib/copies/offer";

export default {
    getMyQuizResult: {
        type: types.quizResult,
        args: {
            lessonId: { type: new GraphQLNonNull(GraphQLString) },
        },
        resolve: (
            _: any,
            { lessonId }: { lessonId: string },
            context: GQLContext,
        ) => getMyQuizResult(lessonId, context),
    },
    getQuizResults: {
        type: new GraphQLList(types.quizStudentResult),
        args: {
            lessonId: { type: new GraphQLNonNull(GraphQLString) },
        },
        resolve: (
            _: any,
            { lessonId }: { lessonId: string },
            context: GQLContext,
        ) => getQuizResults(lessonId, context),
    },
    getLesson: {
        type: types.lessonType,
        args: {
            id: {
                type: new GraphQLNonNull(GraphQLID),
            },
        },
        resolve: (_: any, { id }: { id: string }, context: GQLContext) =>
            getLesson(id, context),
    },
    getLessonDetails: {
        type: types.lessonType,
        args: {
            id: {
                type: new GraphQLNonNull(GraphQLString),
            },
            courseId: {
                type: GraphQLString,
            },
            preview: {
                type: GraphQLBoolean,
            },
        },
        resolve: async (
            _: any,
            {
                id,
                courseId,
                preview,
            }: { id: string; courseId?: string; preview?: boolean },
            context: GQLContext,
        ) => {
            const lesson = await getLessonDetails(
                id,
                context,
                courseId,
                preview,
            );
            await noteLessonOpened(context, lesson);
            await offerPersonalCopy(context, lesson);
            return lesson;
        },
    },
};
