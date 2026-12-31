/**
 * What anyone may read about this site from elsewhere (app/api/public): its products on sale, its public posts and its public
 * events. The same things the shop, blog and events pages show, as data, so another website or program can list them.
 */
import { DATE_LOCALE, productPath } from "@courselit/utils";
import mongoose from "mongoose";
import CourseModel from "@models/Course";
import MembershipModel from "@models/Membership";
import PaymentPlanModel from "@models/PaymentPlan";
import { Constants } from "@courselit/common-models";
import { getPlanPrice } from "@courselit/utils";
import { introOf } from "@/lib/blog-audience";

export const MAX_IDS = 24;
const MAX_LIST = 300;
const MAX_POSTS = 50;

/** Readable from any page, never with a sign-in, and not kept. */
export const PUBLIC_HEADERS = {
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-store",
};

/** The ids in "a,b,c" that can be ids, at most MAX_IDS. */
export const idsIn = (text: string | null): string[] =>
    (text || "")
        .split(",")
        .filter((id) => /^[\w-]{1,64}$/.test(id))
        .slice(0, MAX_IDS);

/** The price of a product in words: nothing when there is no plan to read one from. */
export function priceOf(
    product: { defaultPaymentPlan?: string },
    plans: any[],
    currency?: string,
): { free: boolean; price: string } {
    const plan =
        plans.find((p) => p.planId === product.defaultPaymentPlan) ?? plans[0];
    if (!plan) return { free: false, price: "" };
    const { amount, period } = getPlanPrice(plan);
    if (!amount) return { free: true, price: "" };
    const code = (currency || "AUD").toUpperCase();
    let money: string;
    try {
        money = new Intl.NumberFormat(DATE_LOCALE, {
            style: "currency",
            currency: code,
        }).format(amount);
    } catch {
        money = `${amount.toFixed(2)} ${code}`;
    }
    return { free: false, price: money + period };
}

/** The opening words of a post as plain text, for a list. */
export function summaryOf(doc: string | undefined, max = 200): string {
    let words = "";
    try {
        const walk = (node: any) => {
            if (words.length > max) return;
            if (typeof node?.text === "string") words += node.text;
            if (Array.isArray(node?.content)) {
                node.content.forEach(walk);
                words += " ";
            }
        };
        walk(JSON.parse(doc || "{}"));
    } catch {
        return "";
    }
    words = words.replace(/\s+/g, " ").trim();
    if (words.length <= max) return words;
    return `${words.slice(0, max).replace(/\s+\S*$/, "")}…`;
}

/** Products on sale: all the listed ones, or the asked ones (unlisted ones only when asked for, as with their direct links). */
export async function publicProducts(domain: any, ids: string[] | null) {
    if (ids && !ids.length) return [];
    const courses = await CourseModel
        .find({
            domain: domain._id,
            published: true,
            type: { $ne: Constants.CourseType.BLOG },
            ...(ids ? { courseId: { $in: ids } } : { privacy: Constants.ProductAccessType.PUBLIC }),
        })
        .sort({ title: 1 })
        .limit(MAX_LIST);
    const plans = await PaymentPlanModel.find({
        domain: domain._id,
        entityId: { $in: courses.map((c) => c.courseId) },
        entityType: Constants.MembershipEntityType.COURSE,
        archived: false,
    });
    return courses.map((c) => ({
        id: c.courseId,
        title: c.title,
        page: `/p/${c.pageId}`,
        open: productPath({
            type: c.type,
            kind: c.kind,
            slug: c.slug,
            courseId: c.courseId,
        }),
        ...priceOf(
            c,
            plans.filter((p) => p.entityId === c.courseId),
            domain.settings?.currencyISOCode,
        ),
    }));
}

/** Which of these products this person has. */
export async function ownedAmong(domain: mongoose.Types.ObjectId, userId: string, ids: string[]): Promise<string[]> {
    if (!ids.length) return [];
    const rows = await MembershipModel.find({
        domain,
        userId,
        entityId: { $in: ids },
        entityType: Constants.MembershipEntityType.COURSE,
        status: Constants.MembershipStatus.ACTIVE,
    });
    const has = new Set(rows.map((m) => m.entityId));
    return ids.filter((id) => has.has(id));
}

const PUBLIC_POST = {
    type: Constants.CourseType.BLOG,
    published: true,
    privacy: Constants.ProductAccessType.PUBLIC,
};
const isLimited = (p: any) => !!p.audience && p.audience !== "public";
const presentPost = (p: any) => ({
    id: p.courseId,
    title: p.title,
    url: `/blog/${p.slug}/${p.courseId}`,
    date: p.createdAt ? new Date(p.createdAt).toISOString() : "",
    image: p.featuredImage?.file || p.featuredImage?.thumbnail || "",
    limited: isLimited(p),
});

/** The newest public posts, each with its opening words. */
export async function publicPosts(domain: mongoose.Types.ObjectId, count: number) {
    const wanted = Math.min(MAX_POSTS, Math.max(0, Math.floor(count) || 0));
    if (!wanted) return [];
    const posts = await CourseModel
        .find({ domain, ...PUBLIC_POST })
        .sort({ createdAt: -1 })
        .limit(wanted);
    return posts.map((p) => ({
        ...presentPost(p),
        summary: summaryOf(isLimited(p) ? introOf(p.description) : p.description),
    }));
}

/** One public post with its words (a TipTap document). The words of a limited post never leave: only its opening. */
export async function publicPost(domain: mongoose.Types.ObjectId, id: string) {
    if (!/^[\w-]{1,64}$/.test(id)) return null;
    const p = await CourseModel.findOne({ domain, courseId: id, ...PUBLIC_POST });
    if (!p) return null;
    let doc: unknown = { type: "doc", content: [] };
    try {
        doc = JSON.parse((isLimited(p) ? introOf(p.description) : p.description) || "{}");
    } catch {
        /* nothing readable */
    }
    return { ...presentPost(p), doc };
}
