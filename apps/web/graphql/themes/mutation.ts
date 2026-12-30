import { GraphQLNonNull, GraphQLString } from "graphql";
import types from "./types";
import { GraphQLJSONObject } from "graphql-type-json";
import { ThemeStyle } from "@courselit/page-models";
import { GraphQLList } from "graphql";
import {
    addPresetThemes,
    createTheme,
    deleteTheme,
    renameTheme,
    setBrandThemes,
    switchTheme,
    updateDraftTheme,
    updateSimpleTheme,
} from "./logic";
import GQLContext from "@models/GQLContext";

export default {
    updateDraftTheme: {
        type: types.themeType,
        args: {
            themeId: { type: new GraphQLNonNull(GraphQLString) },
            colors: { type: GraphQLJSONObject },
            typography: { type: GraphQLJSONObject },
            interactives: { type: GraphQLJSONObject },
            structure: { type: GraphQLJSONObject },
        },
        resolve: async (
            _: any,
            {
                themeId,
                colors,
                typography,
                interactives,
                structure,
            }: {
                themeId: string;
                colors?: ThemeStyle["colors"];
                typography?: ThemeStyle["typography"];
                interactives?: ThemeStyle["interactives"];
                structure?: ThemeStyle["structure"];
            },
            context: GQLContext,
        ) =>
            updateDraftTheme(
                themeId,
                context,
                colors,
                typography,
                interactives,
                structure,
            ),
    },
    createTheme: {
        type: types.themeType,
        args: {
            name: { type: new GraphQLNonNull(GraphQLString) },
            baseThemeId: { type: GraphQLString },
            simple: { type: new GraphQLNonNull(GraphQLJSONObject) },
        },
        resolve: (_: any, { name, baseThemeId, simple }: any, context: GQLContext) =>
            createTheme(name, baseThemeId || "classic", simple, context),
    },
    updateSimpleTheme: {
        type: types.themeType,
        args: {
            themeId: { type: new GraphQLNonNull(GraphQLString) },
            simple: { type: new GraphQLNonNull(GraphQLJSONObject) },
        },
        resolve: (_: any, { themeId, simple }: any, context: GQLContext) =>
            updateSimpleTheme(themeId, simple, context),
    },
    renameTheme: {
        type: types.themeType,
        args: {
            themeId: { type: new GraphQLNonNull(GraphQLString) },
            name: { type: new GraphQLNonNull(GraphQLString) },
        },
        resolve: (_: any, { themeId, name }: any, context: GQLContext) =>
            renameTheme(themeId, name, context),
    },
    deleteTheme: {
        type: GraphQLJSONObject,
        args: { themeId: { type: new GraphQLNonNull(GraphQLString) } },
        resolve: (_: any, { themeId }: any, context: GQLContext) =>
            deleteTheme(themeId, context),
    },
    setBrandThemes: {
        type: GraphQLJSONObject,
        args: { brandThemes: { type: new GraphQLNonNull(GraphQLJSONObject) } },
        resolve: (_: any, { brandThemes }: any, context: GQLContext) =>
            setBrandThemes(brandThemes, context),
    },
    addPresetThemes: {
        type: GraphQLJSONObject,
        args: { ids: { type: new GraphQLList(GraphQLString) } },
        resolve: (_: any, { ids }: any, context: GQLContext) =>
            addPresetThemes(ids, context),
    },
    switchTheme: {
        type: types.themeType,
        args: {
            themeId: { type: new GraphQLNonNull(GraphQLString) },
        },
        resolve: async (_: any, { themeId }: any, context: GQLContext) =>
            switchTheme(themeId, context),
    },
};
