import { Constants, type PaymentPlan } from "@courselit/common-models";
import type StripePayment from "@/payments-new/stripe-payment";
import { GraphQLBoolean, GraphQLFloat, GraphQLList, GraphQLNonNull, GraphQLString } from "graphql";
import { GraphQLJSONObject } from "graphql-type-json";
import GQLContext from "@/models/GQLContext";
import DomainModel from "@models/Domain";
import CommunityModel from "@models/Community";
import MembershipModel from "@models/Membership";
import PaymentPlanModel from "@models/PaymentPlan";
import { assertManager, checkIfAuthenticated } from "@/lib/graphql";
import { checkPermission, roundMoney } from "@courselit/utils";
import constants from "@/config/constants";
import { getPaymentMethodFromSettings } from "@/payments-new";
import { grantIncludedAccess } from "@/lib/tier-access";
import { changePlan } from "@/lib/plan-change";
import UserModel from "@models/User";
import { createCommunity, deleteCommunity } from "../communities/logic";
import { createPlan, changeDefaultPlan } from "../paymentplans/logic";
import { siteBrands } from "@/lib/brands";

const { permissions } = constants;
const cleanList = (list: unknown, max = 40) => Array.from(new Set((Array.isArray(list) ? list : []).map((b) => String(b).trim()).filter(Boolean))).slice(0, max);
const KINDS = ["course", "album", "book", "game", "art", "software", "download"];
const ruleOf = (r: PaymentPlan["includes"]) => ({ all: !!r?.all, brands: cleanList(r?.brands), kinds: cleanList(r?.kinds).filter((k) => KINDS.includes(k)) });

/** Memberships (communities with plans: paid, or one free plan) with what each includes and how many people are in it. */
async function getMembershipTiers(ctx: GQLContext) {
    assertManager(ctx);
    const domain = ctx.subdomain._id;
    const communities = await CommunityModel.find({ domain, deleted: { $ne: true } });
    const plans = await PaymentPlanModel.find({
        domain,
        entityType: "community",
        archived: false,
        entityId: { $in: communities.map((c) => c.communityId) },
    });
    // Every brand the site knows, also ones with no products yet (so a plan can include a brand before its first release):
    // products' brands (published or not), brands given a theme, and brands already named in plans and memberships.
    const brands = await siteBrands(domain);
    const tiers: any[] = [];
    for (const c of communities) {
        const mine = plans.filter((p) => p.entityId === c.communityId);
        if (!mine.length) continue;
        const members = await MembershipModel.countDocuments({ domain, entityType: "community", entityId: c.communityId, status: "active" });
        tiers.push({
            communityId: c.communityId,
            name: c.name,
            members,
            plans: await Promise.all(mine.map(async (p) => ({ planId: p.planId, name: p.name, isDefault: c.defaultPaymentPlan === p.planId, includes: p.type === "free" ? ruleOf({}) : ruleOf(p.includes ?? c.includes), inherited: p.type !== "free" && !p.includes, type: p.type, oneTimeAmount: p.oneTimeAmount, subscriptionMonthlyAmount: p.subscriptionMonthlyAmount, subscriptionYearlyAmount: p.subscriptionYearlyAmount, emiAmount: p.emiAmount, includedProducts: (p.includedProducts || []).length, members: await MembershipModel.countDocuments({ domain, entityType: "community", entityId: c.communityId, paymentPlanId: p.planId, status: "active", isIncludedInPlan: { $ne: true } }) }))),
            includes: { all: !!c.includes?.all, brands: c.includes?.brands || [] },
            enabled: !!c.enabled,
        });
    }
    return { tiers, brands };
}

/** The people on a membership's paid plans. */
async function getTierSubscribers(ctx: GQLContext, communityId: string) {
    assertManager(ctx);
    const domain = ctx.subdomain._id;
    const paid = await PaymentPlanModel.find({ domain, entityType: "community", entityId: communityId, type: { $ne: "free" } });
    const memberships = await MembershipModel.find({ domain, entityType: "community", entityId: communityId, status: "active", isIncludedInPlan: { $ne: true }, paymentPlanId: { $in: paid.map((p) => p.planId) } }).limit(500);
    const users = await UserModel.find({ domain, userId: { $in: memberships.map((m) => m.userId) } }, { userId: 1, name: 1, email: 1 });
    const byId = new Map(users.map((u) => [u.userId, u]));
    return {
        people: memberships
            .map((m) => ({ membershipId: m.membershipId, name: byId.get(m.userId)?.name || "", email: byId.get(m.userId)?.email || "", planId: m.paymentPlanId, paying: !!m.subscriptionId, ending: !!m.cancelAtPeriodEnd }))
            .sort((a, b) => a.email.localeCompare(b.email)),
    };
}

async function changeSubscriberPlan(ctx: GQLContext, membershipId: string, planId: string, chargeNow: boolean) {
    assertManager(ctx);
    return changePlan({ domain: ctx.subdomain._id, membershipId, planId, chargeNow });
}

/** Sets what ONE PLAN of a membership includes by rule (everything, whole brands and/or kinds of product) and gives it now to that plan's members. */
async function setPlanIncludes(ctx: GQLContext, planId: string, all: boolean, brands: string[], kinds: string[]) {
    assertManager(ctx);
    const domain = ctx.subdomain._id;
    const plan = await PaymentPlanModel.findOne({ domain, planId, entityType: "community", archived: false });
    if (!plan) throw new Error("Plan not found");
    // A free plan gives its community (and My Calendar, which every signed-in person has) and nothing else.
    if (plan.type === "free") throw new Error("A free plan includes no products");
    plan.includes = ruleOf({ all, brands, kinds });
    plan.markModified("includes");
    await plan.save();
    const members = await MembershipModel.find({ domain, entityType: "community", entityId: plan.entityId, paymentPlanId: plan.planId, status: "active", isIncludedInPlan: { $ne: true } });
    for (const m of members) await grantIncludedAccess({ domain, userId: m.userId, plan, sessionId: m.sessionId });
    return { saved: true, members: members.length };
}

/** Adds another plan (its own price, billing period and access) to an existing membership. */
async function addMembershipPlan(ctx: GQLContext, a: { communityId: string; name: string; price: number; period: string; all: boolean; brands: string[]; kinds: string[] }) {
    assertManager(ctx);
    const domain = ctx.subdomain._id;
    const community = await CommunityModel.findOne({ domain, communityId: a.communityId, deleted: { $ne: true } });
    if (!community) throw new Error("Membership not found");
    const name = String(a.name || "").trim();
    if (!name) throw new Error("Give the plan a name");
    if (name.length > 80) throw new Error("The plan name is too long (80 characters at most)");
    if (a.period === "free") {
        const free = await PaymentPlanModel.findOne({ domain, entityType: "community", entityId: a.communityId, archived: false, type: "free" });
        if (free) throw new Error("This membership already has a free plan");
        const plan = await createPlan({ name, type: Constants.PaymentPlanType.FREE, entityId: a.communityId, entityType: Constants.MembershipEntityType.COMMUNITY, ctx });
        return { planId: plan.planId };
    }
    if (!["monthly", "yearly"].includes(a.period)) throw new Error("Choose monthly or yearly billing");
    const price = roundMoney(Number(a.price));
    if (!(price > 0)) throw new Error("Give a price above zero");
    const clash = await PaymentPlanModel.findOne({ domain, entityType: "community", entityId: a.communityId, archived: false, name });
    if (clash) throw new Error("This membership already has a plan with that name");
    const plan = await createPlan({
        name,
        type: Constants.PaymentPlanType.SUBSCRIPTION,
        ...(a.period === "yearly" ? { subscriptionYearlyAmount: price } : { subscriptionMonthlyAmount: price }),
        entityId: a.communityId,
        entityType: Constants.MembershipEntityType.COMMUNITY,
        ctx,
    });
    try {
        await setPlanIncludes(ctx, plan.planId, a.all, a.brands, a.kinds);
    } catch (e) {
        await PaymentPlanModel.deleteOne({ domain, planId: plan.planId }).catch(() => undefined);
        throw e;
    }
    return { planId: plan.planId };
}

/** Sets what a membership includes by rule (everything, or whole brands) and gives it now to current members. */
async function setMembershipIncludes(ctx: GQLContext, communityId: string, all: boolean, brands: string[]) {
    assertManager(ctx);
    const domain = ctx.subdomain._id;
    const community = await CommunityModel.findOne({ domain, communityId });
    if (!community) throw new Error("Membership not found");
    const clean = Array.from(new Set((brands || []).map((b) => String(b).trim()).filter(Boolean))).slice(0, 40);
    community.includes = { all: !!all, brands: clean };
    community.markModified("includes");
    await community.save();
    // Current members get what is now included (nothing is taken away from anyone by changing a rule).
    const plans = await PaymentPlanModel.find({ domain, entityType: "community", entityId: communityId, archived: false, type: { $ne: "free" } });
    let granted = 0;
    for (const plan of plans) {
        const members = await MembershipModel.find({ domain, entityType: "community", entityId: communityId, paymentPlanId: plan.planId, status: "active" });
        for (const m of members) {
            await grantIncludedAccess({ domain, userId: m.userId, plan, sessionId: m.sessionId });
            granted += 1;
        }
    }
    return { saved: true, members: granted };
}

/**
 * One step: a community, a monthly (and optional yearly) subscription plan as its default, and what it includes.
 * If any step fails the half-made community is removed, so nothing is left behind.
 */
async function createMembership(ctx: GQLContext, a: { name: string; planName?: string; price: number; period: string; all: boolean; brands: string[]; kinds?: string[] }) {
    assertManager(ctx);
    const name = String(a.name || "").trim();
    if (!name) throw new Error("Give the membership a name");
    if (name.length > 80) throw new Error("The name is too long (80 characters at most)");
    const money = (n: unknown) => roundMoney(Number(n));
    if (a.period === "free") {
        // A free membership: its community (posts, members) and My Calendar; no products. People join at once.
        const community = await createCommunity({ name, ctx });
        try {
            const plan = await createPlan({ name: String(a.planName || "").trim().slice(0, 80) || "Free", type: Constants.PaymentPlanType.FREE, entityId: community.communityId, entityType: Constants.MembershipEntityType.COMMUNITY, ctx });
            await changeDefaultPlan({ planId: plan.planId, entityId: community.communityId, entityType: Constants.MembershipEntityType.COMMUNITY, ctx });
            await CommunityModel.updateOne({ domain: ctx.subdomain._id, communityId: community.communityId }, { $set: { autoAcceptMembers: true } });
            return { communityId: community.communityId, planId: plan.planId };
        } catch (e) {
            await deleteCommunity({ ctx, id: community.communityId }).catch(() => undefined);
            throw e;
        }
    }
    // A plan has one billing period: monthly or yearly.
    if (!["monthly", "yearly"].includes(a.period)) throw new Error("Choose monthly or yearly billing");
    const price = money(a.price);
    if (!(price > 0)) throw new Error("Give a price above zero");
    const community = await createCommunity({ name, ctx });
    try {
        const plan = await createPlan({
            name: String(a.planName || "").trim().slice(0, 80) || "Membership",
            type: Constants.PaymentPlanType.SUBSCRIPTION,
            ...(a.period === "yearly" ? { subscriptionYearlyAmount: price } : { subscriptionMonthlyAmount: price }),
            entityId: community.communityId,
            entityType: Constants.MembershipEntityType.COMMUNITY,
            ctx,
        });
        await changeDefaultPlan({ planId: plan.planId, entityId: community.communityId, entityType: Constants.MembershipEntityType.COMMUNITY, ctx });
        await setPlanIncludes(ctx, plan.planId, !!a.all, a.brands || [], a.kinds || []);
        return { communityId: community.communityId, planId: plan.planId };
    } catch (e) {
        await deleteCommunity({ ctx, id: community.communityId }).catch(() => undefined);
        throw e;
    }
}

/** The signed-in person's running memberships (for the badges and the manage-subscription button). */
async function getMyMemberships(ctx: GQLContext) {
    checkIfAuthenticated(ctx);
    const domain = ctx.subdomain._id;
    const mine = await MembershipModel.find({ domain, userId: ctx.user.userId, entityType: "community", status: "active", isIncludedInPlan: { $ne: true } });
    const out: any[] = [];
    for (const m of mine) {
        const plan = await PaymentPlanModel.findOne({ domain, planId: m.paymentPlanId });
        if (!plan || plan.type === "free") continue;
        const c = await CommunityModel.findOne({ domain, communityId: m.entityId });
        out.push({ name: c?.name || "Membership", plan: plan.name, type: plan.type, canManage: !!m.stripeCustomerId });
    }
    return { memberships: out };
}

/** Opens Stripe's self-service billing portal (cancel, change card, see invoices) for the signed-in person. */
async function manageSubscription(ctx: GQLContext, returnUrl: string) {
    checkIfAuthenticated(ctx);
    const domain = ctx.subdomain._id;
    const m = await MembershipModel.findOne({ domain, userId: ctx.user.userId, stripeCustomerId: { $exists: true, $ne: null } }).sort({ updatedAt: -1 });
    if (!m?.stripeCustomerId) throw new Error("There is no subscription to manage");
    const d = await DomainModel.findById(domain);
    if (!d) throw new Error("The site was not found");
    const method = (await getPaymentMethodFromSettings(d.settings, "stripe")) as StripePayment | null;
    if (!method) throw new Error("Stripe is not set up.");
    const stripe = method.stripe;
    // The portal needs a saved setup in Stripe: use the account's default one, or make one that allows cancelling.
    let configuration: string | undefined;
    const existing = await stripe.billingPortal.configurations.list({ is_default: true, limit: 1 });
    if (existing.data.length && existing.data[0].features?.subscription_cancel?.enabled) {
        configuration = existing.data[0].id;
    } else {
        configuration = (
            await stripe.billingPortal.configurations.create({
                business_profile: { headline: `${d.settings?.title || "Your"} subscription` },
                features: {
                    subscription_cancel: { enabled: true, mode: "at_period_end" },
                    payment_method_update: { enabled: true },
                    invoice_history: { enabled: true },
                },
            })
        ).id;
    }
    const url = new URL(returnUrl, ctx.address).toString();
    const session = await stripe.billingPortal.sessions.create({ customer: m.stripeCustomerId, return_url: url, configuration });
    return { url: session.url };
}

export default {
    queries: {
        getMembershipTiers: { type: GraphQLJSONObject, resolve: (_: unknown, __: unknown, ctx: GQLContext) => getMembershipTiers(ctx) },
        // The site's brands, for choosing who an email goes to (broadcast filters, a blog post's Publish tab).
        getBrandNames: {
            type: new GraphQLList(GraphQLString),
            resolve: (_: unknown, __: unknown, ctx: GQLContext) => {
                checkIfAuthenticated(ctx);
                if (!checkPermission(ctx.user.permissions, [permissions.manageUsers, permissions.manageSettings, permissions.manageCourse, permissions.manageAnyCourse])) throw new Error("You are not allowed to do this");
                return siteBrands(ctx.subdomain._id);
            },
        },
        getMyMemberships: { type: GraphQLJSONObject, resolve: (_: unknown, __: unknown, ctx: GQLContext) => getMyMemberships(ctx) },
        getTierSubscribers: { type: GraphQLJSONObject, args: { communityId: { type: new GraphQLNonNull(GraphQLString) } }, resolve: (_: unknown, a: any, ctx: GQLContext) => getTierSubscribers(ctx, a.communityId) },
    },
    mutations: {
        changeSubscriberPlan: {
            type: GraphQLJSONObject,
            args: {
                membershipId: { type: new GraphQLNonNull(GraphQLString) },
                planId: { type: new GraphQLNonNull(GraphQLString) },
                chargeNow: { type: new GraphQLNonNull(GraphQLBoolean) },
            },
            resolve: (_: unknown, a: any, ctx: GQLContext) => changeSubscriberPlan(ctx, a.membershipId, a.planId, a.chargeNow),
        },
        createMembership: {
            type: GraphQLJSONObject,
            args: {
                name: { type: new GraphQLNonNull(GraphQLString) },
                planName: { type: GraphQLString },
                kinds: { type: new GraphQLList(GraphQLString) },
                price: { type: new GraphQLNonNull(GraphQLFloat) },
                period: { type: new GraphQLNonNull(GraphQLString) },
                all: { type: new GraphQLNonNull(GraphQLBoolean) },
                brands: { type: new GraphQLList(GraphQLString) },
            },
            resolve: (_: unknown, a: any, ctx: GQLContext) => createMembership(ctx, { name: a.name, planName: a.planName, price: a.price, period: a.period, all: a.all, brands: a.brands || [], kinds: a.kinds || [] }),
        },
        setPlanIncludes: {
            type: GraphQLJSONObject,
            args: {
                planId: { type: new GraphQLNonNull(GraphQLString) },
                all: { type: new GraphQLNonNull(GraphQLBoolean) },
                brands: { type: new GraphQLList(GraphQLString) },
                kinds: { type: new GraphQLList(GraphQLString) },
            },
            resolve: (_: unknown, a: any, ctx: GQLContext) => setPlanIncludes(ctx, a.planId, a.all, a.brands || [], a.kinds || []),
        },
        addMembershipPlan: {
            type: GraphQLJSONObject,
            args: {
                communityId: { type: new GraphQLNonNull(GraphQLString) },
                name: { type: new GraphQLNonNull(GraphQLString) },
                price: { type: new GraphQLNonNull(GraphQLFloat) },
                period: { type: new GraphQLNonNull(GraphQLString) },
                all: { type: new GraphQLNonNull(GraphQLBoolean) },
                brands: { type: new GraphQLList(GraphQLString) },
                kinds: { type: new GraphQLList(GraphQLString) },
            },
            resolve: (_: unknown, a: any, ctx: GQLContext) => addMembershipPlan(ctx, { ...a, brands: a.brands || [], kinds: a.kinds || [] }),
        },
        setMembershipIncludes: {
            type: GraphQLJSONObject,
            args: {
                communityId: { type: new GraphQLNonNull(GraphQLString) },
                all: { type: new GraphQLNonNull(GraphQLBoolean) },
                brands: { type: new GraphQLList(GraphQLString) },
            },
            resolve: (_: unknown, a: any, ctx: GQLContext) => setMembershipIncludes(ctx, a.communityId, a.all, a.brands || []),
        },
        manageSubscription: {
            type: GraphQLJSONObject,
            args: { returnUrl: { type: new GraphQLNonNull(GraphQLString) } },
            resolve: (_: unknown, a: any, ctx: GQLContext) => manageSubscription(ctx, a.returnUrl),
        },
    },
};
