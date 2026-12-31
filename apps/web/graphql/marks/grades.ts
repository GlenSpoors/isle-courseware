import type { SiteInfo } from "@courselit/common-models";
import { GraphQLString } from "graphql";
import { GraphQLJSONObject } from "graphql-type-json";
import GQLContext from "@/models/GQLContext";
import DomainModel from "@models/Domain";
import CourseModel from "@models/Course";
import { checkIfAuthenticated } from "@/lib/graphql";
import { checkPermission, countryOf } from "@courselit/utils";
import constants from "@/config/constants";
import { cleanGradeBands, DEFAULT_GRADE_BANDS } from "@/lib/grades";

const { permissions } = constants;

export default {
    queries: {
        // The site's grade bands (anyone signed in: students see their grade).
        getGradeBands: {
            type: GraphQLJSONObject,
            resolve: async (_: unknown, __: unknown, ctx: GQLContext) => {
                checkIfAuthenticated(ctx);
                const domain = await DomainModel.findById(ctx.subdomain._id);
                // The site's bands, and the bands of any course that has its own ({ courseId: bands }).
                const own = await CourseModel
                    .find({ domain: ctx.subdomain._id, gradeBands: { $exists: true, $ne: null } }, { courseId: 1, gradeBands: 1 })
                    .lean();
                const courses: Record<string, unknown> = {};
                for (const c of own) if (Array.isArray(c.gradeBands) && c.gradeBands.length) courses[c.courseId] = c.gradeBands;
                return { bands: domain?.settings?.gradeBands?.length ? domain.settings.gradeBands : DEFAULT_GRADE_BANDS, courses };
            },
        },
        // For the results statement: the person's name and who is issuing it.
        getResultsHeader: {
            type: GraphQLJSONObject,
            resolve: async (_: unknown, __: unknown, ctx: GQLContext) => {
                checkIfAuthenticated(ctx);
                const s: Partial<SiteInfo> = ctx.subdomain.settings || {};
                return {
                    name: ctx.user.name || ctx.user.email,
                    email: ctx.user.email,
                    issuer: s.businessName || s.title || "",
                    abn: s.businessAbn || "",
                    businessNumber: countryOf(s).businessNumber,
                };
            },
        },
    },
    mutations: {
        setGradeBands: {
            type: GraphQLJSONObject,
            // With courseId the bands are that course's own (empty bands remove them: the site's bands apply again).
            args: { bands: { type: GraphQLString }, courseId: { type: GraphQLString } },
            resolve: async (_: unknown, { bands, courseId }: { bands: string; courseId?: string }, ctx: GQLContext) => {
                checkIfAuthenticated(ctx);
                if (!checkPermission(ctx.user.permissions, [permissions.manageSettings])) {
                    throw new Error("You are not allowed to do this");
                }
                if (courseId) {
                    const course = await CourseModel.findOne({ domain: ctx.subdomain._id, courseId });
                    if (!course) throw new Error("Course not found");
                    const parsed = bands ? JSON.parse(bands) : [];
                    if (!parsed.length) {
                        await CourseModel.updateOne({ _id: course._id }, { $unset: { gradeBands: 1 } });
                        return { courseId, bands: null };
                    }
                    const own = cleanGradeBands(parsed);
                    await CourseModel.updateOne({ _id: course._id }, { $set: { gradeBands: own } });
                    return { courseId, bands: own };
                }
                const clean = bands ? cleanGradeBands(JSON.parse(bands)) : DEFAULT_GRADE_BANDS;
                await DomainModel.updateOne({ _id: ctx.subdomain._id }, { $set: { "settings.gradeBands": clean } });
                return { bands: clean };
            },
        },
    },
};
