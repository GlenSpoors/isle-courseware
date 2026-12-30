import { GraphQLBoolean, GraphQLList, GraphQLNonNull, GraphQLString } from "graphql";
import { GraphQLJSONObject } from "graphql-type-json";
import GQLContext from "@/models/GQLContext";
import {
    cancelShare,
    getBlogShareInfo,
    getSocialAccounts,
    removeSocialAccount,
    retryShare,
    saveSocialAccount,
    shareBlog,
} from "./logic";

const required = (type: any) => new GraphQLNonNull(type);

/** Sharing a blog post's preview to other places (Bluesky, Facebook, LinkedIn), now or later. */
export default {
    queries: {
        getSocialAccounts: {
            type: new GraphQLList(GraphQLJSONObject),
            resolve: (_: any, __: any, ctx: GQLContext) => getSocialAccounts(ctx),
        },
        getBlogShareInfo: {
            type: GraphQLJSONObject,
            args: { courseId: { type: required(GraphQLString) } },
            resolve: (_: any, { courseId }: any, ctx: GQLContext) => getBlogShareInfo(courseId, ctx),
        },
    },
    mutations: {
        saveSocialAccount: {
            type: GraphQLJSONObject,
            args: { platform: { type: required(GraphQLString) }, config: { type: required(GraphQLJSONObject) } },
            resolve: (_: any, { platform, config }: any, ctx: GQLContext) => saveSocialAccount(platform, config, ctx),
        },
        removeSocialAccount: {
            type: GraphQLBoolean,
            args: { platform: { type: required(GraphQLString) } },
            resolve: (_: any, { platform }: any, ctx: GQLContext) => removeSocialAccount(platform, ctx),
        },
        shareBlog: {
            type: new GraphQLList(GraphQLJSONObject),
            args: {
                courseId: { type: required(GraphQLString) },
                platforms: { type: required(new GraphQLList(required(GraphQLString))) },
                texts: { type: GraphQLJSONObject },
                when: { type: GraphQLString },
            },
            resolve: (_: any, { courseId, platforms, texts, when }: any, ctx: GQLContext) =>
                shareBlog(courseId, platforms, texts ?? {}, when, ctx),
        },
        cancelShare: {
            type: GraphQLBoolean,
            args: { id: { type: required(GraphQLString) } },
            resolve: (_: any, { id }: any, ctx: GQLContext) => cancelShare(id, ctx),
        },
        retryShare: {
            type: GraphQLJSONObject,
            args: { id: { type: required(GraphQLString) } },
            resolve: (_: any, { id }: any, ctx: GQLContext) => retryShare(id, ctx),
        },
    },
};
