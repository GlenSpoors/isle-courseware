import { GraphQLBoolean, GraphQLNonNull, GraphQLString } from "graphql";
import { GraphQLJSONObject } from "graphql-type-json";
import GQLContext from "@/models/GQLContext";
import UserModel from "@/models/User";
import CourseModel from "@models/Course";
import { checkIfAuthenticated } from "@/lib/graphql";

/**
 * "I own this elsewhere": a person can mark a product that is sold on another platform (it lists sources) as
 * owned. It is an honour-system mark: it gives no access, it just shows the product in My content with a link
 * to where they got it.
 */
async function setOwnedElsewhere(
    ctx: GQLContext,
    courseId: string,
    owned: boolean,
) {
    checkIfAuthenticated(ctx);
    const where = { domain: ctx.subdomain._id, userId: ctx.user.userId };
    if (owned) {
        const course: any = await (CourseModel as any).findOne({
            domain: ctx.subdomain._id,
            courseId,
            published: true,
        });
        const sources = course?.details?.sources ?? [];
        if (!course || sources.length === 0) {
            throw new Error("This product does not list another place to buy it");
        }
        const mine: any = await (UserModel as any).findOne(where);
        if (!(mine?.ownedElsewhere ?? []).some((x: any) => x.courseId === courseId)) {
            await (UserModel as any).updateOne(where, {
                $push: { ownedElsewhere: { courseId, at: new Date() } },
            });
        }
    } else {
        await (UserModel as any).updateOne(where, {
            $pull: { ownedElsewhere: { courseId } },
        });
    }
    return { courseId, owned };
}

/** What the person marked as owned elsewhere, with each product's sources. */
async function getOwnedElsewhere(ctx: GQLContext) {
    checkIfAuthenticated(ctx);
    const mine: any = await (UserModel as any).findOne({
        domain: ctx.subdomain._id,
        userId: ctx.user.userId,
    });
    const ids = (mine?.ownedElsewhere ?? []).map((x: any) => x.courseId);
    if (!ids.length) return { items: [] };
    const courses: any[] = await (CourseModel as any).find({
        domain: ctx.subdomain._id,
        courseId: { $in: ids },
        published: true,
    });
    return {
        items: courses.map((course) => ({
            id: course.courseId,
            title: course.title,
            slug: course.slug,
            pageId: course.pageId,
            featuredImage: course.featuredImage,
            featuredImageAnchor: course.featuredImageAnchor,
            kind: course.kind,
            brand: course.brand,
            type: course.type,
            sources: course.details?.sources ?? [],
        })),
    };
}

export default {
    queries: {
        getOwnedElsewhere: {
            type: GraphQLJSONObject,
            resolve: (_: any, __: any, ctx: GQLContext) =>
                getOwnedElsewhere(ctx),
        },
    },
    mutations: {
        setOwnedElsewhere: {
            type: GraphQLJSONObject,
            args: {
                courseId: { type: new GraphQLNonNull(GraphQLString) },
                owned: { type: new GraphQLNonNull(GraphQLBoolean) },
            },
            resolve: (_: any, { courseId, owned }: any, ctx: GQLContext) =>
                setOwnedElsewhere(ctx, courseId, owned),
        },
    },
};
