import { checkIfAuthenticated } from "@/lib/graphql";
import { responses } from "@config/strings";
import {
    MembershipEntityType,
    PaymentPlan,
    Constants,
    PaymentPlanType,
} from "@courselit/common-models";
import CourseModel from "@models/Course";
import CommunityModel, { InternalCommunity } from "@models/Community";
import constants from "@config/constants";
import { checkPermission } from "@courselit/utils";
import PaymentPlanModel, { InternalPaymentPlan } from "@models/PaymentPlan";
import { Domain } from "@models/Domain";
import { InternalCourse } from "@courselit/orm-models";
import GQLContext from "@models/GQLContext";
import {
    checkDuplicatePlan,
    checkIncludedProducts,
    validatePaymentPlan,
} from "./helpers";
import mongoose, { HydratedDocument } from "mongoose";
import MembershipModel from "@models/Membership";
import { runPostMembershipTasks } from "../users/logic";
import ActivityModel from "@models/Activity";
const { MembershipEntityType: membershipEntityType } = Constants;
const { permissions } = constants;

async function fetchEntity(
    entityType: MembershipEntityType,
    entityId: string,
    ctx: GQLContext,
): Promise<
    HydratedDocument<InternalCourse> | HydratedDocument<InternalCommunity> | null
> {
    if (entityType === membershipEntityType.COURSE) {
        return await CourseModel.findOne({
            domain: ctx.subdomain._id,
            courseId: entityId,
        });
    } else if (entityType === membershipEntityType.COMMUNITY) {
        return await CommunityModel.findOne({
            domain: ctx.subdomain._id,
            communityId: entityId,
            deleted: false,
        });
    }
    return null;
}

function checkEntityManagementPermission(
    entityType: MembershipEntityType,
    ctx: GQLContext,
) {
    if (entityType === membershipEntityType.COURSE) {
        if (
            !checkPermission(ctx.user.permissions, [
                permissions.manageAnyCourse,
                permissions.manageCourse,
            ])
        ) {
            throw new Error(responses.action_not_allowed);
        }
    } else if (entityType === membershipEntityType.COMMUNITY) {
        if (
            !checkPermission(ctx.user.permissions, [
                permissions.manageCommunity,
            ])
        ) {
            throw new Error(responses.action_not_allowed);
        }
    }
}

export async function getPlan({ planId, ctx }: { planId: string; ctx: GQLContext }) {
    checkIfAuthenticated(ctx);

    const plan = await PaymentPlanModel.findOne({
        domain: ctx.subdomain._id,
        planId,
        archived: false,
    });

    if (!plan) {
        throw new Error(responses.item_not_found);
    }

    const entity = await fetchEntity(plan.entityType, plan.entityId, ctx);

    if (!entity) {
        throw new Error(responses.item_not_found);
    }

    checkEntityManagementPermission(plan.entityType, ctx);

    return plan;
}

export async function getPlans({
    entityId,
    entityType,
    ctx,
}: {
    entityId: string;
    entityType: MembershipEntityType;
    ctx: GQLContext;
}): Promise<PaymentPlan[]> {
    return PaymentPlanModel.find<PaymentPlan>({
        domain: ctx.subdomain._id,
        entityId,
        entityType,
        archived: false,
        internal: false,
    }).lean() as unknown as PaymentPlan[];
}

export async function getPlansForEntity({
    entityId,
    entityType,
    ctx,
}: {
    entityId: string;
    entityType: MembershipEntityType;
    ctx: GQLContext;
}): Promise<PaymentPlan[]> {
    checkIfAuthenticated(ctx);

    const entity = await fetchEntity(entityType, entityId, ctx);

    if (!entity) {
        throw new Error(responses.item_not_found);
    }

    checkEntityManagementPermission(entityType, ctx);

    return (await PaymentPlanModel.find<PaymentPlan>({
        domain: ctx.subdomain._id,
        entityId,
        entityType,
        archived: false,
        internal: false,
    }).lean()) as unknown as PaymentPlan[];
}

export async function createPlan({
    name,
    type,
    oneTimeAmount,
    emiAmount,
    emiTotalInstallments,
    subscriptionMonthlyAmount,
    subscriptionYearlyAmount,
    entityId,
    entityType,
    description,
    ctx,
    includedProducts,
}: {
    name: string;
    type: PaymentPlanType;
    oneTimeAmount?: number;
    emiAmount?: number;
    emiTotalInstallments?: number;
    subscriptionMonthlyAmount?: number;
    subscriptionYearlyAmount?: number;
    entityId: string;
    entityType: MembershipEntityType;
    description?: string;
    ctx: GQLContext;
    includedProducts?: string[];
}): Promise<PaymentPlan> {
    checkIfAuthenticated(ctx);

    const entity = await fetchEntity(entityType, entityId, ctx);
    if (!entity) {
        throw new Error(responses.item_not_found);
    }

    checkEntityManagementPermission(entityType, ctx);

    const paymentPlanPayload: Partial<InternalPaymentPlan> = {
        domain: ctx.subdomain._id,
        userId: ctx.user.userId,
        entityId,
        entityType,
        name,
        type,
        oneTimeAmount,
        emiAmount,
        emiTotalInstallments,
        subscriptionMonthlyAmount,
        subscriptionYearlyAmount,
        description,
        includedProducts,
    };

    await validatePaymentPlan(paymentPlanPayload, ctx.subdomain.settings);
    await checkDuplicatePlan(paymentPlanPayload);
    await checkIncludedProducts(ctx.subdomain._id, paymentPlanPayload);

    const paymentPlan = await PaymentPlanModel.create(paymentPlanPayload);

    if (!entity.defaultPaymentPlan) {
        entity.defaultPaymentPlan =
            paymentPlan.planId;
    }
    await entity.save();

    return paymentPlan;
}

export async function updatePlan({
    planId,
    name,
    type,
    oneTimeAmount,
    emiAmount,
    emiTotalInstallments,
    subscriptionMonthlyAmount,
    subscriptionYearlyAmount,
    description,
    ctx,
    includedProducts,
}: {
    planId: string;
    name?: string;
    type?: PaymentPlanType;
    oneTimeAmount?: number;
    emiAmount?: number;
    emiTotalInstallments?: number;
    subscriptionMonthlyAmount?: number;
    subscriptionYearlyAmount?: number;
    description?: string;
    ctx: GQLContext;
    includedProducts?: string[];
}): Promise<PaymentPlan> {
    checkIfAuthenticated(ctx);

    const paymentPlan = await PaymentPlanModel.findOne({
        domain: ctx.subdomain._id,
        planId,
        archived: false,
    });

    if (!paymentPlan) {
        throw new Error(responses.item_not_found);
    }

    const entity = await fetchEntity(
        paymentPlan.entityType,
        paymentPlan.entityId,
        ctx,
    );

    if (!entity) {
        throw new Error(responses.item_not_found);
    }

    checkEntityManagementPermission(paymentPlan.entityType, ctx);

    if (name !== undefined) paymentPlan.name = name;
    if (type !== undefined) paymentPlan.type = type;
    if (oneTimeAmount !== undefined) paymentPlan.oneTimeAmount = oneTimeAmount;
    if (emiAmount !== undefined) paymentPlan.emiAmount = emiAmount;
    if (emiTotalInstallments !== undefined)
        paymentPlan.emiTotalInstallments = emiTotalInstallments;
    if (subscriptionMonthlyAmount !== undefined)
        paymentPlan.subscriptionMonthlyAmount = subscriptionMonthlyAmount;
    if (subscriptionYearlyAmount !== undefined)
        paymentPlan.subscriptionYearlyAmount = subscriptionYearlyAmount;
    if (description !== undefined) paymentPlan.description = description;
    if (includedProducts !== undefined)
        paymentPlan.includedProducts = includedProducts;

    await validatePaymentPlan(paymentPlan, ctx.subdomain.settings);
    await checkDuplicatePlan(paymentPlan, true);
    await checkIncludedProducts(ctx.subdomain._id, paymentPlan);

    await paymentPlan.save();

    return paymentPlan;
}

export async function archivePaymentPlan({
    planId,
    ctx,
}: {
    planId: string;
    ctx: GQLContext;
}): Promise<PaymentPlan> {
    checkIfAuthenticated(ctx);

    const paymentPlan = await PaymentPlanModel.findOne({
        domain: ctx.subdomain._id,
        planId,
        archived: false,
    });

    if (!paymentPlan) {
        throw new Error(responses.item_not_found);
    }

    const entity = await fetchEntity(
        paymentPlan.entityType,
        paymentPlan.entityId,
        ctx,
    );

    if (!entity) {
        throw new Error(responses.item_not_found);
    }

    checkEntityManagementPermission(paymentPlan.entityType, ctx);

    if (
        entity.defaultPaymentPlan ===
        paymentPlan.planId
    ) {
        throw new Error(responses.default_payment_plan_cannot_be_archived);
    }

    paymentPlan.archived = true;
    await paymentPlan.save();

    return paymentPlan;
}

export async function changeDefaultPlan({
    planId,
    entityId,
    entityType,
    ctx,
}: {
    planId: string;
    entityId: string;
    entityType: MembershipEntityType;
    ctx: GQLContext;
}): Promise<PaymentPlan> {
    checkIfAuthenticated(ctx);

    const entity = await fetchEntity(entityType, entityId, ctx);

    if (!entity) {
        throw new Error(responses.item_not_found);
    }

    checkEntityManagementPermission(entityType, ctx);

    const paymentPlan = await PaymentPlanModel.findOne({
        domain: ctx.subdomain._id,
        planId,
        archived: false,
    });

    if (!paymentPlan) {
        throw new Error(responses.item_not_found);
    }

    entity.defaultPaymentPlan =
        paymentPlan.planId;
    await entity.save();

    return paymentPlan;
}

/** The site's own free plan, used when the owner gives somebody a product or makes a community. Made with the site. */
export async function getInternalPaymentPlan(ctx: GQLContext) {
    const plan = await PaymentPlanModel.findOne({
        domain: ctx.subdomain._id,
        internal: true,
    });
    if (!plan) throw new Error("This site has no built-in free plan");
    return plan;
}

export async function createInternalPaymentPlan(
    domain: Domain,
    userId: string,
) {
    return await PaymentPlanModel.create({
        domain: domain._id,
        name: constants.internalPaymentPlanName,
        type: Constants.PaymentPlanType.FREE,
        internal: true,
        userId: userId,
        entityId: "internal",
        entityType: membershipEntityType.COURSE,
    });
}

export async function getIncludedProducts({
    entityId,
    entityType,
    ctx,
}: {
    entityId: string;
    entityType: MembershipEntityType;
    ctx: GQLContext;
}) {
    const paymentPlans = (await PaymentPlanModel.find(
        {
            domain: ctx.subdomain._id,
            entityId,
            entityType,
            archived: false,
        },
        {
            includedProducts: 1,
        },
    ).lean()) as unknown as PaymentPlan[];

    const allIncludedProducts = paymentPlans.flatMap(
        (plan) => plan.includedProducts || [],
    );

    const products = (await CourseModel.find({
        domain: ctx.subdomain._id,
        courseId: { $in: allIncludedProducts },
        published: true,
    }).lean()) as unknown as InternalCourse[];

    return products;
}

export async function addIncludedProductsMemberships({
    domain,
    userId,
    paymentPlan,
    sessionId,
}: {
    domain: mongoose.Types.ObjectId;
    userId: string;
    paymentPlan: PaymentPlan;
    sessionId: string;
}) {
    // Products ticked in the plan plus those its membership rules include (all products, or whole brands).
    const { grantIncludedAccess } = await import("@/lib/tier-access");
    await grantIncludedAccess({ domain, userId, plan: paymentPlan, sessionId });
}

export async function deleteMembershipsActivatedViaPaymentPlan({
    domain,
    userId,
    paymentPlanId,
}: {
    domain: mongoose.Types.ObjectId;
    userId: string;
    paymentPlanId: string;
}) {
    await ActivityModel.deleteMany({
        domain,
        userId,
        type: constants.activityTypes[0],
        "metadata.isIncludedInPlan": true,
        "metadata.paymentPlanId": paymentPlanId,
    });
    const included = {
        domain,
        userId,
        paymentPlanId: paymentPlanId,
        entityType: Constants.MembershipEntityType.COURSE,
        isIncludedInPlan: true,
    };
    const going = (await MembershipModel.find(included)) || [];
    await MembershipModel.deleteMany(included);
    if (going.length) {
        const { withdrawAccess } = await import("@/lib/tier-access");
        await withdrawAccess({
            domain,
            userId,
            courseIds: going.map((m) => m.entityId),
            endedPlanId: paymentPlanId,
        });
    }
}

export async function deleteProductsFromPaymentPlans({
    domain,
    courseId,
}: {
    domain: mongoose.Types.ObjectId;
    courseId: string;
}) {
    await PaymentPlanModel.updateMany(
        { domain, includedProducts: { $in: [courseId] } },
        { $pull: { includedProducts: courseId } },
    );
}

// ---- Saved plans -----------------------------------------------------------
// A saved plan is a site-wide pricing template: it belongs to no product, so it is
// never offered to buyers. Applying one to a product makes an ordinary plan there
// (a copy: later changes to either do not affect the other).
const TEMPLATE_ENTITY_ID = "template";

function checkCanManagePlans(ctx: GQLContext) {
    checkIfAuthenticated(ctx);
    if (
        !checkPermission(ctx.user.permissions, [
            permissions.manageAnyCourse,
            permissions.manageCourse,
        ])
    ) {
        throw new Error(responses.action_not_allowed);
    }
}

const cleanTags = (values?: string[]) =>
    Array.from(
        new Set((values ?? []).map((value) => String(value).trim()).filter(Boolean)),
    ).slice(0, 50);

/** Makes sure the built-in Free plan exists, so it is always there to use. */
async function ensureBuiltinFreePlan(ctx: GQLContext) {
    const existing = await PaymentPlanModel.findOne({
        domain: ctx.subdomain._id,
        entityId: TEMPLATE_ENTITY_ID,
        builtin: true,
    });
    if (existing) {
        if (existing.archived) {
            existing.archived = false;
            await existing.save();
        }
        return;
    }
    await PaymentPlanModel.create({
        domain: ctx.subdomain._id,
        userId: ctx.user.userId,
        entityId: TEMPLATE_ENTITY_ID,
        entityType: membershipEntityType.COURSE,
        name: "Free",
        type: Constants.PaymentPlanType.FREE,
        description: "No charge.",
        builtin: true,
    });
}

export async function getPlanTemplates({
    ctx,
}: {
    ctx: GQLContext;
}): Promise<PaymentPlan[]> {
    checkCanManagePlans(ctx);
    await ensureBuiltinFreePlan(ctx);
    return (await PaymentPlanModel.find({
        domain: ctx.subdomain._id,
        entityId: TEMPLATE_ENTITY_ID,
        archived: false,
    })
        .sort({ builtin: -1, createdAt: 1 })
        .lean()) as unknown as PaymentPlan[];
}

type PlanFields = {
    name?: string;
    type?: PaymentPlanType;
    oneTimeAmount?: number;
    emiAmount?: number;
    emiTotalInstallments?: number;
    subscriptionMonthlyAmount?: number;
    subscriptionYearlyAmount?: number;
    description?: string;
    brands?: string[];
    productIds?: string[];
};

export async function createPlanTemplate({
    fields,
    ctx,
}: {
    fields: PlanFields;
    ctx: GQLContext;
}): Promise<PaymentPlan> {
    checkCanManagePlans(ctx);
    const payload: Partial<InternalPaymentPlan> = {
        ...fields,
        brands: cleanTags(fields.brands),
        productIds: cleanTags(fields.productIds),
        domain: ctx.subdomain._id,
        userId: ctx.user.userId,
        entityId: TEMPLATE_ENTITY_ID,
        entityType: membershipEntityType.COURSE,
    };
    await validatePaymentPlan(payload, ctx.subdomain.settings);
    return await PaymentPlanModel.create(payload);
}

export async function updatePlanTemplate({
    templateId,
    fields,
    ctx,
}: {
    templateId: string;
    fields: PlanFields;
    ctx: GQLContext;
}): Promise<PaymentPlan> {
    checkCanManagePlans(ctx);
    const template = await PaymentPlanModel.findOne({
        domain: ctx.subdomain._id,
        planId: templateId,
        entityId: TEMPLATE_ENTITY_ID,
        archived: false,
    });
    if (!template) {
        throw new Error(responses.item_not_found);
    }
    if (template.builtin) {
        throw new Error("The built-in Free plan cannot be changed.");
    }
    const keys: (keyof PlanFields)[] = [
        "name",
        "type",
        "oneTimeAmount",
        "emiAmount",
        "emiTotalInstallments",
        "subscriptionMonthlyAmount",
        "subscriptionYearlyAmount",
        "description",
    ];
    for (const key of keys) {
        if (fields[key] !== undefined) template.set(key, fields[key]);
    }
    if (fields.brands !== undefined) template.brands = cleanTags(fields.brands);
    if (fields.productIds !== undefined)
        template.productIds = cleanTags(fields.productIds);
    await validatePaymentPlan(template, ctx.subdomain.settings);
    await template.save();
    return template;
}

export async function saveAsPlanTemplate({
    planId,
    ctx,
}: {
    planId: string;
    ctx: GQLContext;
}): Promise<PaymentPlan> {
    checkCanManagePlans(ctx);
    const plan = await PaymentPlanModel.findOne({
        domain: ctx.subdomain._id,
        planId,
        archived: false,
        internal: false,
    });
    if (!plan) {
        throw new Error(responses.item_not_found);
    }
    const fields = {
        name: plan.name,
        type: plan.type,
        oneTimeAmount: plan.oneTimeAmount,
        emiAmount: plan.emiAmount,
        emiTotalInstallments: plan.emiTotalInstallments,
        subscriptionMonthlyAmount: plan.subscriptionMonthlyAmount,
        subscriptionYearlyAmount: plan.subscriptionYearlyAmount,
        description: plan.description,
    };
    // The same plan saved twice is one saved plan.
    const existing = await PaymentPlanModel.findOne({
        domain: ctx.subdomain._id,
        entityId: TEMPLATE_ENTITY_ID,
        archived: false,
        ...fields,
    });
    if (existing) {
        return existing;
    }
    return await PaymentPlanModel.create({
        ...fields,
        domain: ctx.subdomain._id,
        userId: ctx.user.userId,
        entityId: TEMPLATE_ENTITY_ID,
        entityType: membershipEntityType.COURSE,
    });
}

export async function applyPlanTemplate({
    templateId,
    entityId,
    entityType,
    ctx,
}: {
    templateId: string;
    entityId: string;
    entityType: MembershipEntityType;
    ctx: GQLContext;
}): Promise<PaymentPlan> {
    checkCanManagePlans(ctx);
    const template = await PaymentPlanModel.findOne({
        domain: ctx.subdomain._id,
        planId: templateId,
        entityId: TEMPLATE_ENTITY_ID,
        archived: false,
    });
    if (!template) {
        throw new Error(responses.item_not_found);
    }
    return await createPlan({
        name: template.name,
        type: template.type,
        oneTimeAmount: template.oneTimeAmount,
        emiAmount: template.emiAmount,
        emiTotalInstallments: template.emiTotalInstallments,
        subscriptionMonthlyAmount: template.subscriptionMonthlyAmount,
        subscriptionYearlyAmount: template.subscriptionYearlyAmount,
        description: template.description,
        entityId,
        entityType,
        ctx,
    });
}

export async function archivePlanTemplate({
    templateId,
    ctx,
}: {
    templateId: string;
    ctx: GQLContext;
}): Promise<PaymentPlan> {
    checkCanManagePlans(ctx);
    const template = await PaymentPlanModel.findOne({
        domain: ctx.subdomain._id,
        planId: templateId,
        entityId: TEMPLATE_ENTITY_ID,
        archived: false,
    });
    if (!template) {
        throw new Error(responses.item_not_found);
    }
    if (template.builtin) {
        throw new Error("The built-in Free plan cannot be removed.");
    }
    template.archived = true;
    await template.save();
    return template;
}
