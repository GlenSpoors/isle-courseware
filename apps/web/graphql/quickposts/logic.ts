import GQLContext from "@/models/GQLContext";
import QuickPostModel from "@/models/QuickPost";
import UserModel from "@/models/User";
import constants from "@/config/constants";
import { responses } from "@/config/strings";
import { checkIfAuthenticated } from "@/lib/graphql";
import { checkPermission } from "@courselit/utils";
import { deleteMedia } from "@/services/medialit";
import { sealFreshUpload } from "@/lib/fresh-upload";
import CourseModel from "@/models/Course";
import { previewOf } from "../social/logic";

export const MAX_TEXT = 1000;
export const MAX_MEDIA = 4;
/** A member may make this many short posts an hour. */
export const MAX_PER_HOUR = 20;
const KINDS = ["image", "audio", "video"] as const;

/** image/png → image, and so on; anything else is not a quick-post picture, sound or video. */
export function kindOf(mimeType: string): (typeof KINDS)[number] | null {
    const type = String(mimeType || "").split("/")[0];
    return (KINDS as readonly string[]).includes(type) ? (type as any) : null;
}

const canModerate = (ctx: GQLContext) =>
    checkPermission(ctx.user.permissions, [constants.permissions.manageCommunity]);

export async function createQuickPost(text: string, media: any[] | undefined, ctx: GQLContext) {
    checkIfAuthenticated(ctx);
    const words = String(text ?? "").trim().slice(0, MAX_TEXT);
    const items = (media ?? []).slice(0, MAX_MEDIA);
    if (!words && !items.length) throw new Error("Write something or add a picture, sound or video.");
    const lastHour = await QuickPostModel.countDocuments({
        domain: ctx.subdomain._id,
        userId: ctx.user.userId,
        createdAt: { $gt: new Date(Date.now() - 3600_000) },
    });
    if (lastHour >= MAX_PER_HOUR && !canModerate(ctx)) throw new Error("That is a lot of posts in one hour: try again a little later.");
    const sealed: any[] = [];
    for (const m of items) {
        const kind = kindOf(m?.mimeType);
        if (!kind || !m?.mediaId) throw new Error("Only pictures, sounds and videos can be added.");
        sealed.push({ kind, media: await sealFreshUpload(m.mediaId) });
    }
    const post = await QuickPostModel.create({
        domain: ctx.subdomain._id,
        userId: ctx.user.userId,
        text: words,
        media: sealed,
    });
    return (await present([post.toObject()], ctx))[0];
}

async function present(posts: any[], ctx: GQLContext) {
    const ids = Array.from(new Set(posts.map((p) => p.userId)));
    const users: any[] = await UserModel.find(
        { domain: ctx.subdomain._id, userId: { $in: ids } },
        { userId: 1, name: 1, avatar: 1, _id: 0 },
    ).lean();
    const by = new Map(users.map((u) => [u.userId, u]));
    return posts.map((p) => ({
        postId: p.postId,
        userId: p.userId,
        author: { name: by.get(p.userId)?.name || "A member", avatar: by.get(p.userId)?.avatar || null },
        text: p.text,
        media: (p.media ?? []).map((m: any) => ({
            kind: m.kind,
            url: m.media?.file,
            thumbnail: m.media?.thumbnail,
            name: m.media?.originalFileName,
            mimeType: m.media?.mimeType,
        })),
        createdAt: p.createdAt,
        canDelete: p.userId === ctx.user.userId || canModerate(ctx),
    }));
}

export async function getQuickPosts(page: number | undefined, limit: number | undefined, userId: string | undefined, ctx: GQLContext) {
    checkIfAuthenticated(ctx);
    const size = Math.min(Math.max(limit || 20, 1), 50);
    const skip = (Math.max(page || 1, 1) - 1) * size;
    const query: any = { domain: ctx.subdomain._id, deleted: false };
    if (userId) query.userId = userId;
    const posts = await QuickPostModel.find(query).sort({ createdAt: -1 }).skip(skip).limit(size).lean();
    return present(posts, ctx);
}

export async function deleteQuickPost(postId: string, ctx: GQLContext) {
    checkIfAuthenticated(ctx);
    const post: any = await QuickPostModel.findOne({ domain: ctx.subdomain._id, postId, deleted: false });
    if (!post) throw new Error(responses.item_not_found);
    if (post.userId !== ctx.user.userId && !canModerate(ctx)) throw new Error(responses.action_not_allowed);
    for (const m of post.media ?? []) {
        try {
            if (m.media?.mediaId) await deleteMedia(m.media.mediaId);
        } catch {
            /* the file may already be gone */
        }
    }
    post.deleted = true;
    post.media = [];
    await post.save();
    return true;
}

/** Public, published blog posts as cards for the Feed: title, a short preview, a picture and the link. Newest first. */
export async function getFeedBlogs(limit: number | undefined, ctx: GQLContext) {
    checkIfAuthenticated(ctx);
    const size = Math.min(Math.max(limit || 20, 1), 50);
    const blogs: any[] = await CourseModel.find({
        domain: ctx.subdomain._id,
        type: "blog",
        published: true,
        privacy: "public",
    })
        .sort({ createdAt: -1 })
        .limit(size)
        .lean();
    return blogs.map((c) => {
        const { summary, image } = previewOf(c.description);
        return {
            courseId: c.courseId,
            title: c.title,
            summary: summary.length > 240 ? summary.slice(0, 239).replace(/\s+\S*$/, "") + "…" : summary,
            image: c.featuredImage?.file || image || "",
            link: `/blog/${c.slug}/${c.courseId}`,
            createdAt: c.createdAt,
        };
    });
}
