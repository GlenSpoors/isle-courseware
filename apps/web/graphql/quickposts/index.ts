import { GraphQLBoolean, GraphQLInt, GraphQLList, GraphQLNonNull, GraphQLString } from "graphql";
import { GraphQLJSONObject } from "graphql-type-json";
import GQLContext from "@/models/GQLContext";
import { createQuickPost, deleteQuickPost, getFeedBlogs, getQuickPosts } from "./logic";

/** Short posts in the Feed: words plus pictures, sounds or videos. */
export default {
    queries: {
        getQuickPosts: {
            type: new GraphQLList(GraphQLJSONObject),
            args: { page: { type: GraphQLInt }, limit: { type: GraphQLInt }, userId: { type: GraphQLString } },
            resolve: (_: any, { page, limit, userId }: any, ctx: GQLContext) => getQuickPosts(page, limit, userId, ctx),
        },
        getFeedBlogs: {
            type: new GraphQLList(GraphQLJSONObject),
            args: { limit: { type: GraphQLInt } },
            resolve: (_: any, { limit }: any, ctx: GQLContext) => getFeedBlogs(limit, ctx),
        },
    },
    mutations: {
        createQuickPost: {
            type: GraphQLJSONObject,
            args: { text: { type: GraphQLString }, media: { type: new GraphQLList(GraphQLJSONObject) } },
            resolve: (_: any, { text, media }: any, ctx: GQLContext) => createQuickPost(text, media, ctx),
        },
        deleteQuickPost: {
            type: GraphQLBoolean,
            args: { postId: { type: new GraphQLNonNull(GraphQLString) } },
            resolve: (_: any, { postId }: any, ctx: GQLContext) => deleteQuickPost(postId, ctx),
        },
    },
};
