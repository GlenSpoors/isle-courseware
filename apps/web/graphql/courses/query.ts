import {
    GraphQLString,
    GraphQLInt,
    GraphQLNonNull,
    GraphQLList,
    GraphQLEnumType,
    GraphQLBoolean,
} from "graphql";
import types from "./types";
import CourseModel from "@/models/Course";
import { Constants } from "@courselit/common-models";
import {
    getCourse,
    getCoursesAsAdmin,
    getCourseOrThrow,
    getMembers,
    getProducts,
    getProductsCount,
    getProductOwners,
    getCourseCertificateTemplate,
} from "./logic";
import GQLContext from "../../models/GQLContext";
import Filter from "./models/filter";
import constants from "../../config/constants";
import { reports, courseMember } from "./types/reports";
import userTypes from "../users/types";
import { MembershipStatus } from "@courselit/common-models";

const { course, media, blog } = constants;

const courseFilters = new GraphQLEnumType({
    name: "CourseFilters",
    values: {
        [course.toUpperCase()]: { value: course },
        [media.toUpperCase()]: { value: media },
        [blog.toUpperCase()]: { value: blog },
    },
});

export default {
    getProductOwners: {
        type: new GraphQLList(userTypes.userType),
        resolve: (_: any, __: any, context: GQLContext) => getProductOwners(context),
    },
    getCourse: {
        type: types.courseType,
        args: {
            id: {
                type: new GraphQLNonNull(GraphQLString),
            },
            asGuest: {
                type: GraphQLBoolean,
            },
            preview: {
                type: GraphQLBoolean,
            },
        },
        resolve: (
            _: any,
            {
                id,
                asGuest,
                preview,
            }: { id: string; asGuest?: boolean; preview?: boolean },
            context: GQLContext,
        ) => getCourse(id, context, asGuest, preview),
    },
    getCoursesAsAdmin: {
        type: new GraphQLList(types.adminCourseItemType),
        args: {
            offset: {
                type: new GraphQLNonNull(GraphQLInt),
            },
            searchText: {
                type: GraphQLString,
            },
            filterBy: {
                type: new GraphQLList(courseFilters),
            },
        },
        resolve: (
            _: any,
            {
                offset,
                searchText,
                filterBy,
            }: { offset: number; searchText?: string; filterBy?: Filter[] },
            context: GQLContext,
        ) => getCoursesAsAdmin({ offset, context, searchText, filterBy }),
    },
    getProducts: {
        type: new GraphQLList(types.courseType),
        args: {
            page: {
                type: GraphQLInt,
            },
            limit: {
                type: GraphQLInt,
            },
            filterBy: {
                type: new GraphQLList(courseFilters),
            },
            tags: {
                type: new GraphQLList(GraphQLString),
            },
            ids: {
                type: new GraphQLList(GraphQLString),
            },
            publicView: {
                type: GraphQLBoolean,
            },
            sort: {
                type: GraphQLInt,
            },
            brand: {
                type: GraphQLString,
            },
            kind: {
                type: GraphQLString,
            },
        },
        resolve: (
            _: any,
            {
                brand,
                kind,
                page,
                limit,
                filterBy,
                tags,
                ids,
                publicView,
                sort,
            }: {
                brand?: string;
                kind?: string;
                page: number;
                limit: number;
                filterBy?: Filter[];
                tags?: string[];
                ids?: string[];
                publicView?: boolean;
                sort?: number;
            },
            context: GQLContext,
        ) =>
            getProducts({
                page,
                limit,
                filterBy,
                tags,
                ids,
                publicView,
                sort,
                brand,
                kind,
                ctx: context,
            }),
    },
    getProductsCount: {
        type: GraphQLInt,
        args: {
            filterBy: { type: new GraphQLList(courseFilters) },
            tags: { type: new GraphQLList(GraphQLString) },
            ids: { type: new GraphQLList(GraphQLString) },
            publicView: {
                type: GraphQLBoolean,
            },
            brand: { type: GraphQLString },
            kind: { type: GraphQLString },
        },
        resolve: (
            _: any,
            {
                filterBy,
                tags,
                ids,
                publicView,
                brand,
                kind,
            }: {
                kind?: string;
                brand?: string;
                filterBy?: Filter[];
                tags?: string[];
                ids?: string[];
                publicView?: boolean;
            },
            ctx: GQLContext,
        ) => getProductsCount({ ctx, filterBy, tags, ids, publicView, brand, kind }),
    },
    getReports: {
        type: reports,
        args: {
            id: {
                type: new GraphQLNonNull(GraphQLString),
            },
        },
        resolve: (_: any, { id }: { id: string }, ctx: GQLContext) =>
            getCourseOrThrow(undefined, ctx, id),
    },
    getProductMembers: {
        type: new GraphQLList(courseMember),
        args: {
            courseId: {
                type: new GraphQLNonNull(GraphQLString),
            },
            page: {
                type: GraphQLInt,
            },
            limit: {
                type: GraphQLInt,
            },
            status: {
                type: userTypes.membershipStatusType,
            },
            searchText: {
                type: GraphQLString,
            },
        },
        resolve: (
            _: any,
            {
                courseId,
                page,
                limit,
                status,
                searchText,
            }: {
                courseId: string;
                page?: number;
                limit?: number;
                status?: MembershipStatus;
                searchText?: string;
            },
            ctx: GQLContext,
        ) =>
            getMembers({
                courseId,
                ctx,
                page,
                limit,
                status,
                searchText,
            }),
    },
    // Tags used on the blog posts people can see (published and public), for the blog page's filter row.
    getBlogTags: {
        type: new GraphQLList(GraphQLString),
        resolve: async (_: any, __: any, ctx: GQLContext) => {
            const tags: string[] = await CourseModel.distinct("tags", {
                domain: ctx.subdomain._id,
                type: blog,
                published: true,
                privacy: Constants.ProductAccessType.PUBLIC,
            });
            return tags.filter(Boolean).sort((a, b) => a.localeCompare(b));
        },
    },
    getCourseCertificateTemplate: {
        type: types.certificateTemplateType,
        args: {
            courseId: {
                type: new GraphQLNonNull(GraphQLString),
            },
        },
        resolve: (
            _: any,
            { courseId }: { courseId: string },
            context: GQLContext,
        ) => getCourseCertificateTemplate(courseId, context),
    },
};
