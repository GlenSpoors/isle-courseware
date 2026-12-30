import { GraphQLString } from "graphql";
import GQLContext from "../../models/GQLContext";
import types from "./types";
import { GraphQLJSONObject } from "graphql-type-json";
import { GraphQLList, GraphQLNonNull } from "graphql";
import {
    getBrandTheme,
    getBrandThemes,
    getProductTheme,
    getTheme,
    getThemePresets,
    getThemes,
} from "./logic";

export default {
    getTheme: {
        type: types.themeType,
        args: {
            themeId: { type: GraphQLString },
        },
        resolve: (_: any, { themeId }: any, context: GQLContext) =>
            getTheme(context, themeId),
    },
    getBrandThemes: {
        type: GraphQLJSONObject,
        resolve: (_: any, __: any, context: GQLContext) =>
            getBrandThemes(context),
    },
    getThemePresets: {
        type: new GraphQLList(GraphQLJSONObject),
        resolve: (_: any, __: any, context: GQLContext) =>
            getThemePresets(context),
    },
    getProductTheme: {
        type: types.themeType,
        args: { courseId: { type: new GraphQLNonNull(GraphQLString) } },
        resolve: (_: any, { courseId }: any, context: GQLContext) =>
            getProductTheme(courseId, context),
    },
    getBrandTheme: {
        type: types.themeType,
        args: { brand: { type: new GraphQLNonNull(GraphQLString) } },
        resolve: (_: any, { brand }: any, context: GQLContext) =>
            getBrandTheme(brand, context),
    },
    getThemes: {
        type: types.themesType,
        resolve: (_: any, __: any, context: GQLContext) => getThemes(context),
    },
};
