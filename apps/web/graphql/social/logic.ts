import mongoose from "mongoose";
import {
    AUTO_PLATFORMS,
    type AutoPlatform,
    isConnected,
    lockConfig,
    MANUAL_PLATFORMS,
    runShares,
    shareText,
    SOCIAL_ACCOUNTS,
    SOCIAL_POSTS,
} from "@courselit/common-logic";
import { checkPermission } from "@courselit/utils";
import GQLContext from "@/models/GQLContext";
import CourseModel from "@/models/Course";
import constants from "@/config/constants";
import { responses } from "@/config/strings";
import { checkIfAuthenticated } from "@/lib/graphql";
import { canManageCourseInContext } from "../courses/permissions";
import { isOwnFile } from "@/lib/fresh-upload";
import { introOf } from "@/lib/blog-audience";

const { permissions } = constants;
const db = () => mongoose.connection.db!;
const domainOf = (ctx: GQLContext) => ctx.subdomain._id as unknown as mongoose.Types.ObjectId;

const assertSiteManager = (ctx: GQLContext) => {
    checkIfAuthenticated(ctx);
    if (!checkPermission(ctx.user.permissions, [permissions.manageSettings])) {
        throw new Error(responses.action_not_allowed);
    }
};

/** What the dashboard may know about an account: never its secrets. */
function describeAccount(platform: AutoPlatform, account: any) {
    const spec = AUTO_PLATFORMS[platform];
    const config = account?.config ?? {};
    const secret = spec.secret as readonly string[];
    return {
        platform,
        label: spec.label,
        connected: isConnected(account),
        fields: (spec.fields as readonly (readonly string[])[]).map(([key, label]) => ({
            key,
            label,
            secret: secret.includes(key),
            // a saved secret is only reported as saved
            value: secret.includes(key) ? "" : (config[key] ?? ""),
            saved: !!config[key],
        })),
    };
}

export async function getSocialAccounts(ctx: GQLContext) {
    assertSiteManager(ctx);
    const rows: any[] = await db()
        .collection(SOCIAL_ACCOUNTS)
        .find({ domain: domainOf(ctx) })
        .toArray();
    return (Object.keys(AUTO_PLATFORMS) as AutoPlatform[]).map((p) =>
        describeAccount(p, rows.find((r) => r.platform === p)),
    );
}

export async function saveSocialAccount(platform: string, config: Record<string, any>, ctx: GQLContext) {
    assertSiteManager(ctx);
    if (!(platform in AUTO_PLATFORMS)) throw new Error("Unknown place");
    const spec = AUTO_PLATFORMS[platform as AutoPlatform];
    const col = db().collection(SOCIAL_ACCOUNTS);
    const old: any = await col.findOne({ domain: domainOf(ctx), platform });
    const next: Record<string, string> = {};
    for (const [key] of spec.fields as readonly (readonly string[])[]) {
        const given = typeof config?.[key] === "string" ? config[key].trim() : "";
        // an empty secret field means "keep what is saved"
        next[key] = given || old?.config?.[key] || "";
    }
    await col.updateOne(
        { domain: domainOf(ctx), platform },
        { $set: { config: lockConfig(domainOf(ctx), platform as AutoPlatform, next), updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } },
        { upsert: true },
    );
    return (await getSocialAccounts(ctx)).find((a) => a.platform === platform);
}

export async function removeSocialAccount(platform: string, ctx: GQLContext) {
    assertSiteManager(ctx);
    await db().collection(SOCIAL_ACCOUNTS).deleteOne({ domain: domainOf(ctx), platform });
    return true;
}

/** The plain words and the first picture of a post written in the editor. */
export function previewOf(description: string | undefined) {
    let text = "";
    let image = "";
    try {
        const walk = (node: any) => {
            if (node?.type === "image" && !image && node.attrs?.src) image = node.attrs.src;
            if (node?.type === "text") text += node.text;
            for (const c of node?.content ?? []) {
                walk(c);
            }
            if (["paragraph", "heading", "listItem"].includes(node?.type)) text += " ";
        };
        walk(JSON.parse(description || "{}"));
    } catch {
        text = String(description || "");
    }
    return { summary: text.replace(/\s+/g, " ").trim().slice(0, 600), image };
}

export async function loadPost(courseId: string, ctx: GQLContext) {
    checkIfAuthenticated(ctx);
    const course: any = await CourseModel.findOne({ courseId, domain: ctx.subdomain._id, type: "blog" });
    if (!course || !canManageCourseInContext(course, ctx)) throw new Error(responses.item_not_found);
    const { summary, image: inText } = previewOf(course.description);
    // The picture sent with a share is fetched by the server, so it must be one of the site's own files.
    const candidate = course.featuredImage?.file || inText;
    const image = candidate && (await isOwnFile(candidate)) ? candidate : "";
    return {
        course,
        preview: {
            title: course.title as string,
            summary,
            link: `${ctx.address}/blog/${course.slug}/${course.courseId}`,
            imageUrl: image || "",
        },
    };
}

const present = (s: any) => ({
    id: String(s._id),
    platform: s.platform,
    status: s.status,
    scheduledAt: s.scheduledAt,
    postedAt: s.postedAt,
    url: s.url,
    error: s.error,
    text: s.text,
});

export async function getBlogShareInfo(courseId: string, ctx: GQLContext) {
    const { course, preview } = await loadPost(courseId, ctx);
    const rows: any[] = await db().collection(SOCIAL_ACCOUNTS).find({ domain: domainOf(ctx) }).toArray();
    const shares: any[] = await db()
        .collection(SOCIAL_POSTS)
        .find({ domain: domainOf(ctx), courseId })
        .sort({ createdAt: -1 })
        .limit(50)
        .toArray();
    const canSetUp = checkPermission(ctx.user.permissions, [permissions.manageSettings]);
    return {
        published: !!course.published && course.privacy === "public",
        preview,
        // For "Email the brand's contacts": the post's own brand (ticked to start with) and who may read it.
        brand: course.brand || "",
        audience: course.audience || "public",
        // The words suggested for the email: a limited post gives only what anyone may read (its intro).
        emailSummary: course.audience && course.audience !== "public" ? previewOf(introOf(course.description)).summary : preview.summary,
        auto: (Object.keys(AUTO_PLATFORMS) as AutoPlatform[]).map((p) => ({
            platform: p,
            label: AUTO_PLATFORMS[p].label,
            connected: isConnected(rows.find((r) => r.platform === p)),
            text: shareText(preview, p),
        })),
        manual: Object.entries(MANUAL_PLATFORMS).map(([platform, m]) => ({
            platform,
            label: m.label,
            open: m.open,
            text: shareText(preview, platform),
        })),
        shares: shares.map(present),
        canSetUp,
    };
}

export async function shareBlog(
    courseId: string,
    platforms: string[],
    texts: Record<string, string>,
    when: string | null | undefined,
    ctx: GQLContext,
) {
    // Posting goes out under the site's own accounts, so it takes the same right as connecting them.
    assertSiteManager(ctx);
    const { course, preview } = await loadPost(courseId, ctx);
    if (!course.published || course.privacy !== "public") {
        throw new Error("Publish the post and make it public first: other places link back to it.");
    }
    const at = when ? new Date(when) : new Date();
    if (isNaN(at.getTime())) throw new Error("That date and time is not valid.");
    const now = new Date();
    const col = db().collection(SOCIAL_POSTS);
    const made: any[] = [];
    for (const platform of platforms) {
        if (!(platform in AUTO_PLATFORMS)) continue;
        const text = String(texts?.[platform] ?? shareText(preview, platform)).slice(0, AUTO_PLATFORMS[platform as AutoPlatform].max);
        const doc = {
            domain: domainOf(ctx),
            courseId,
            platform,
            text,
            title: preview.title,
            summary: preview.summary,
            link: preview.link,
            imageUrl: preview.imageUrl,
            status: "scheduled",
            scheduledAt: at,
            createdBy: ctx.user.userId,
            createdAt: now,
        };
        const { insertedId } = await col.insertOne(doc);
        made.push(insertedId);
    }
    // Shares for now go out at once; the background worker picks up the later ones.
    if (at <= now) await runShares(db());
    return (await col.find({ _id: { $in: made } }).toArray()).map(present);
}

export async function cancelShare(id: string, ctx: GQLContext) {
    assertSiteManager(ctx);
    const col = db().collection(SOCIAL_POSTS);
    const share: any = await col.findOne({ _id: new mongoose.Types.ObjectId(id), domain: domainOf(ctx) });
    if (!share) throw new Error(responses.item_not_found);
    await loadPost(share.courseId, ctx);
    if (share.status !== "scheduled" && share.status !== "failed") throw new Error("This one has already gone out.");
    await col.updateOne({ _id: share._id }, { $set: { status: "cancelled" } });
    return true;
}

export async function retryShare(id: string, ctx: GQLContext) {
    assertSiteManager(ctx);
    const col = db().collection(SOCIAL_POSTS);
    const share: any = await col.findOne({ _id: new mongoose.Types.ObjectId(id), domain: domainOf(ctx) });
    if (!share || share.status !== "failed") throw new Error(responses.item_not_found);
    await loadPost(share.courseId, ctx);
    await col.updateOne({ _id: share._id }, { $set: { status: "scheduled", scheduledAt: new Date(), error: "" } });
    await runShares(db());
    return present(await col.findOne({ _id: share._id }));
}
