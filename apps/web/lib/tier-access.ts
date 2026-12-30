import mongoose from "mongoose";
import { Constants } from "@courselit/common-models";
import CourseModel from "@models/Course";
import CommunityModel from "@models/Community";
import MembershipModel from "@models/Membership";
import PaymentPlanModel from "@models/PaymentPlan";
import UserModel from "@models/User";
import { error } from "@/services/logger";

/**
 * A membership (a paid community plan) gives access to the products ticked in its plan and, by rule, to every published
 * product of chosen brands or to everything. These helpers work out that list, give it to members (also for products
 * published later), and take it away when the membership ends.
 */
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function includedProductIds(
    domain: mongoose.Types.ObjectId,
    plan: any,
): Promise<string[]> {
    const ids = new Set<string>(plan?.includedProducts ?? []);
    // The rules ("everything", brands, kinds) are for paid plans only: a free tier gets what is ticked in it.
    if (
        plan?.entityType === Constants.MembershipEntityType.COMMUNITY &&
        plan.type !== Constants.PaymentPlanType.FREE
    ) {
        // The plan's own rule wins; plans made before plans had rules use the membership's.
        let rule = plan?.includes;
        if (!rule) {
            const community: any = await (CommunityModel as any).findOne({
                domain,
                communityId: plan.entityId,
            });
            rule = community?.includes;
        }
        const brands: string[] = Array.isArray(rule?.brands) ? rule.brands : [];
        const kinds: string[] = Array.isArray(rule?.kinds) ? rule.kinds : [];
        if (rule?.all || brands.length || kinds.length) {
            // Blog posts are never part of a membership's products.
            const query: any = {
                domain,
                published: true,
                type: { $ne: "blog" },
            };
            if (!rule.all) {
                const any: any[] = [];
                if (brands.length) {
                    any.push({
                        brand: {
                            $in: brands.map(
                                (b) =>
                                    new RegExp(
                                        "^" +
                                            escapeRegex(String(b).trim()) +
                                            "$",
                                        "i",
                                    ),
                            ),
                        },
                    });
                }
                if (kinds.length) {
                    any.push({ kind: { $in: kinds } });
                    // Older products have no kind: they are courses, or downloads by their type.
                    if (kinds.includes("course"))
                        any.push({
                            kind: { $exists: false },
                            type: { $ne: "download" },
                        });
                    if (kinds.includes("download"))
                        any.push({
                            kind: { $exists: false },
                            type: "download",
                        });
                }
                query.$or = any;
            }
            const courses: any[] = await (CourseModel as any).find(query, {
                courseId: 1,
            });
            courses.forEach((c) => ids.add(c.courseId));
        }
    }
    return Array.from(ids);
}

/** Gives one member the products their membership includes (skipping anything they already have). */
export async function grantIncludedAccess(
    {
        domain,
        userId,
        plan,
        sessionId,
    }: {
        domain: mongoose.Types.ObjectId;
        userId: string;
        plan: any;
        sessionId: string;
    },
    only?: string[],
) {
    const { runPostMembershipTasks } = await import("@/graphql/users/logic");
    const ids = (await includedProductIds(domain, plan)).filter(
        (id) => !only || only.includes(id),
    );
    if (!ids.length) return;
    const courses: any[] = await (CourseModel as any).find({
        domain,
        courseId: { $in: ids },
        published: true,
    });
    for (const course of courses) {
        const have = await (MembershipModel as any).findOne({
            domain,
            userId,
            entityId: course.courseId,
            entityType: Constants.MembershipEntityType.COURSE,
            status: Constants.MembershipStatus.ACTIVE,
        });
        if (have) continue;
        const membership = await (MembershipModel as any).create({
            domain,
            userId,
            entityId: course.courseId,
            entityType: Constants.MembershipEntityType.COURSE,
            paymentPlanId: plan.planId,
            status: Constants.MembershipStatus.ACTIVE,
            sessionId,
            isIncludedInPlan: true,
        });
        await runPostMembershipTasks({ domain, membership, paymentPlan: plan });
    }
}

/** A product was published (or changed brand): give it to the current members of every membership whose rules include it. */
export async function syncAccessForCourse(
    domain: mongoose.Types.ObjectId,
    course: any,
) {
    try {
        if (!course?.published) return;
        const plans: any[] = await (PaymentPlanModel as any).find({
            domain,
            entityType: Constants.MembershipEntityType.COMMUNITY,
            archived: false,
            type: { $ne: Constants.PaymentPlanType.FREE },
        });
        for (const plan of plans) {
            const ids = await includedProductIds(domain, plan);
            if (!ids.includes(course.courseId)) continue;
            const members: any[] = await (MembershipModel as any).find({
                domain,
                entityType: Constants.MembershipEntityType.COMMUNITY,
                entityId: plan.entityId,
                paymentPlanId: plan.planId,
                status: Constants.MembershipStatus.ACTIVE,
            });
            for (const m of members) {
                await grantIncludedAccess(
                    { domain, userId: m.userId, plan, sessionId: m.sessionId },
                    [course.courseId],
                );
            }
        }
    } catch (e: any) {
        error(`Could not share a product with members: ${e.message}`, {});
    }
}

/**
 * Takes products back from someone after what gave them has ended. A product stays if they still have an active
 * membership of it, or an active membership (other than the plan that just ended) whose plan includes it. Otherwise it
 * leaves the account's list, which is what opens lessons and files; the progress is kept aside.
 */
export async function withdrawAccess({
    domain,
    userId,
    courseIds,
    endedPlanId,
}: {
    domain: mongoose.Types.ObjectId;
    userId: string;
    courseIds: string[];
    endedPlanId?: string;
}) {
    for (const courseId of Array.from(new Set(courseIds))) {
        const own = await (MembershipModel as any).findOne({
            domain,
            userId,
            entityId: courseId,
            entityType: Constants.MembershipEntityType.COURSE,
            status: Constants.MembershipStatus.ACTIVE,
        });
        if (own) continue;
        if (await givenAgain({ domain, userId, courseId, endedPlanId }))
            continue;
        const user: any = await (UserModel as any).findOne({ domain, userId });
        const entry = user?.purchases?.find((p: any) => p.courseId === courseId);
        if (!entry) continue;
        const kept = entry.toObject ? entry.toObject() : { ...entry };
        await (UserModel as any).updateOne(
            { _id: user._id },
            { $pull: { purchases: { courseId }, endedPurchases: { courseId } } },
        );
        await (UserModel as any).updateOne(
            { _id: user._id },
            { $push: { endedPurchases: kept } },
        );
    }
}

/** Another membership the person is still paying for includes the product: it is given through that one. */
async function givenAgain({
    domain,
    userId,
    courseId,
    endedPlanId,
}: {
    domain: mongoose.Types.ObjectId;
    userId: string;
    courseId: string;
    endedPlanId?: string;
}) {
    const memberships: any[] = await (MembershipModel as any).find({
        domain,
        userId,
        entityType: Constants.MembershipEntityType.COMMUNITY,
        status: Constants.MembershipStatus.ACTIVE,
    });
    for (const m of memberships) {
        if (!m.paymentPlanId || m.paymentPlanId === endedPlanId) continue;
        const plan: any = await (PaymentPlanModel as any).findOne({
            domain,
            planId: m.paymentPlanId,
        });
        if (!plan) continue;
        if (!(await includedProductIds(domain, plan)).includes(courseId))
            continue;
        await grantIncludedAccess(
            { domain, userId, plan, sessionId: m.sessionId },
            [courseId],
        );
        return true;
    }
    return false;
}

/**
 * A membership ended (cancelled, refunded, expired). A product's own membership takes the product back; a paid
 * membership takes back the products it included.
 */
export async function endIncludedAccess(
    domain: mongoose.Types.ObjectId,
    membership: any,
) {
    try {
        if (!membership) return;
        if (membership.entityType === Constants.MembershipEntityType.COURSE) {
            await withdrawAccess({
                domain,
                userId: membership.userId,
                courseIds: [membership.entityId],
            });
            return;
        }
        const { deleteMembershipsActivatedViaPaymentPlan } = await import(
            "@/graphql/paymentplans/logic"
        );
        await deleteMembershipsActivatedViaPaymentPlan({
            domain,
            userId: membership.userId,
            paymentPlanId: membership.paymentPlanId,
        });
    } catch (e: any) {
        error(
            `Could not take back products after membership ${membership?.membershipId} ended: ${e.message}`,
            {},
        );
    }
}
