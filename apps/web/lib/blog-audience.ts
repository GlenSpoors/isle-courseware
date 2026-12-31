import GQLContext from "@/models/GQLContext";
import MembershipModel from "@models/Membership";
import PaymentPlanModel from "@models/PaymentPlan";
import { checkPermission } from "@courselit/utils";
import constants from "@/config/constants";

/**
 * Blog posts can be limited (Course.audience): "subscribers" = any signed-in account (newsletter subscribers
 * have one: the free email tier), "members" = a paid membership, "group" = an active membership of one of the
 * communities in Course.audienceGroups (none chosen: only the people who write posts). The server decides what a reader gets, so the
 * full text of a limited post is never sent to someone who may not read it: they get a short intro instead.
 */
const { permissions } = constants;

export const AUDIENCES = ["public", "subscribers", "members", "group"] as const;

export async function canReadPost(post: { audience?: string; audienceGroups?: string[] }, ctx: GQLContext): Promise<boolean> {
    const audience = post.audience || "public";
    if (audience === "public") return true;
    const user: any = ctx.user;
    if (!user) return false;
    // The people who write posts can always read them.
    if (checkPermission(user.permissions || [], [permissions.manageAnyCourse, permissions.manageCourse])) return true;
    if (audience === "subscribers") return true;
    if (audience === "group") {
        const groups = Array.from(post.audienceGroups || []);
        if (!groups.length) return false;
        return !!(await (MembershipModel as any).exists({
            domain: ctx.subdomain._id, userId: user.userId, entityType: "community", entityId: { $in: groups }, status: "active",
        }));
    }
    // members: an active membership of something paid (not just the free plan, not something that came with another plan).
    const mine: any[] = await (MembershipModel as any).find(
        { domain: ctx.subdomain._id, userId: user.userId, entityType: "community", status: "active", isIncludedInPlan: { $ne: true } },
        { paymentPlanId: 1 },
    );
    if (!mine.length) return false;
    const paid = await (PaymentPlanModel as any).countDocuments({
        domain: ctx.subdomain._id,
        planId: { $in: mine.map((m) => m.paymentPlanId) },
        type: { $ne: "free" },
    });
    return paid > 0;
}

/** The first few paragraphs of a post (as the same JSON document), enough to tempt a reader. */
export function introOf(description: string | undefined): string {
    try {
        const doc = JSON.parse(description || "{}");
        const out: any[] = [];
        let chars = 0;
        for (const node of doc.content || []) {
            if (out.length >= 3 || chars >= 300) break;
            const text = JSON.stringify(node).length; // rough size, so one huge block still counts
            out.push(node);
            chars += Math.min(text, 400);
        }
        return JSON.stringify({ type: "doc", content: out });
    } catch {
        return JSON.stringify({ type: "doc", content: [] });
    }
}

/** For a limited blog post the reader may not read: only the intro, marked gated. Anything else is returned as it was. */
export async function gatePost<T extends { type?: string; audience?: string; audienceGroups?: string[]; description?: string }>(post: T, ctx: GQLContext): Promise<T> {
    if (!post || post.type !== "blog" || !post.audience || post.audience === "public") return post;
    if (await canReadPost(post, ctx)) return post;
    return { ...post, description: introOf(post.description), gated: true };
}
