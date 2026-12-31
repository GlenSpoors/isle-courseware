import { linesAsAnswers, linesTotal, orderLines, soldOut, type OrderLine } from "@/lib/product-variants";
import { onSale } from "@/lib/proof";
import { NextRequest } from "next/server";
import DomainModel, { Domain } from "@models/Domain";
import { auth } from "@/auth";
import User from "@models/User";
import {
    Community,
    Constants,
    Course,
    MembershipEntityType,
    PaymentPlan,
} from "@courselit/common-models";
import CommunityModel from "@models/Community";
import CourseModel from "@models/Course";
import constants from "@config/constants";
import PaymentPlanModel from "@models/PaymentPlan";
import { getPaymentMethodFromSettings } from "@/payments-new";
import { generateUniqueId } from "@courselit/utils";
import InvoiceModel from "@models/Invoice";
import { error } from "@/services/logger";
import { responses } from "@config/strings";
import mongoose from "mongoose";
import { activateMembership } from "../helpers";
import { getMembership } from "@/graphql/users/logic";
import { endIncludedAccess } from "@/lib/tier-access";
import { acceptAtCheckout } from "@/lib/terms";

const { transactionSuccess, transactionFailed, transactionInitiated } =
    constants;

export interface PaymentInitiateRequest {
    id: string;
    type: MembershipEntityType;
    planId: string;
    origin: string;
    joiningReason?: string;
    // The buyer's answers to the item's options, one per option in order.
    options?: string[];
    // A physical item: one entry per combination wanted, each with its answers and how many.
    items?: { options?: string[]; quantity?: number }[];
    // The version of the terms whose box the buyer ticked (asked when the owner has switched it on).
    acceptTerms?: string;
}

export async function POST(req: NextRequest) {
    const body: PaymentInitiateRequest = await req.json();
    const domainName = req.headers.get("domain");

    try {
        const domain = await getDomain(domainName);
        if (!domain) {
            return Response.json(
                { message: "Domain not found" },
                { status: 404 },
            );
        }

        const session = await auth.api.getSession({
            headers: req.headers,
        });
        const user = await getUser(session, domain._id);

        if (!user) {
            return Response.json({}, { status: 401 });
        }

        const { id, type, planId, origin, joiningReason } = body;

        // Plain text only: an object here would reach the database as a condition ("any of these plans") and could match
        // another item's free plan.
        if (
            ![id, type, planId].every((v) => typeof v === "string" && v) ||
            (joiningReason !== undefined && typeof joiningReason !== "string")
        ) {
            return Response.json({ message: "Bad request" }, { status: 400 });
        }

        const entity = await getEntity(type, id, domain._id);
        if (!entity) {
            return Response.json(
                { message: responses.item_not_found },
                { status: 404 },
            );
        }

        // Verify the payment plan belongs to this entity
        const planExists = await PaymentPlanModel.exists({
            domain: domain._id,
            planId: planId,
            entityId: id,
            entityType: type,
            archived: false,
        });

        if (!planExists) {
            return Response.json(
                { message: "Invalid payment plan" },
                { status: 404 },
            );
        }

        // A physical item: sold out items cannot be bought.
        const physical = "details" in entity && entity.details?.physical?.enabled ? entity.details.physical : null;
        // Proof approval: an item whose proof is being tracked goes on sale only when it is live.
        if (physical && !onSale(physical)) {
            return Response.json(
                { status: transactionFailed, error: "This item is not on sale yet." },
                { status: 409 },
            );
        }
        if (physical && soldOut(physical)) {
            return Response.json(
                { status: transactionFailed, error: "Sorry, this item is sold out." },
                { status: 409 },
            );
        }

        const paymentPlan = await getPaymentPlan(domain._id, planId);
        if (!paymentPlan) {
            return Response.json(
                { message: "Invalid payment plan" },
                { status: 400 },
            );
        }

        // A physical item: required options answered, choices among those offered, enough stock, and the price worked out
        // here from the item's own settings (never from what the browser says).
        let lines: OrderLine[] = [];
        if (physical) {
            try {
                const oneTime = paymentPlan.type === Constants.PaymentPlanType.ONE_TIME;
                const asked = Array.isArray(body.items) ? body.items : [{ options: body.options }];
                if (!oneTime && (asked.length > 1 || (asked[0]?.quantity ?? 1) !== 1)) {
                    throw new Error("This price is for one at a time.");
                }
                lines = orderLines(physical, oneTime ? (paymentPlan.oneTimeAmount ?? 0) : 0, asked);
            } catch (e: any) {
                return Response.json({ status: transactionFailed, error: e.message }, { status: 400 });
            }
        }
        // Option extras and quantities change the price of a one-time purchase.
        const priced = physical && paymentPlan.type === Constants.PaymentPlanType.ONE_TIME;
        const customOptions = linesAsAnswers(lines);

        const siteinfo = domain.settings;
        const paymentMethod = await getPaymentMethodFromSettings(siteinfo);

        if (
            !paymentMethod &&
            paymentPlan.type !== Constants.PaymentPlanType.FREE
        ) {
            return Response.json(
                {
                    status: transactionFailed,
                    error: responses.payment_invalid_settings,
                },
                { status: 500 },
            );
        }

        const refusal = await acceptAtCheckout({
            domain: domain._id,
            user,
            accepted: body.acceptTerms,
            item:
                type === Constants.MembershipEntityType.COMMUNITY
                    ? (entity as Community).name
                    : (entity as Course).title,
            headers: req.headers,
        });
        if (refusal) {
            return Response.json(
                { status: transactionFailed, error: refusal },
                { status: 409 },
            );
        }

        const membership = await getMembership({
            domainId: domain._id,
            userId: user.userId,
            entityType: type,
            entityId: id,
            planId,
        });

        if (membership.status === Constants.MembershipStatus.REJECTED) {
            return Response.json({ status: transactionFailed });
        }

        // Someone who has bought a physical item may buy it again (another size, a present). Their record stays as it is.
        const again = !!priced && membership.status === Constants.MembershipStatus.ACTIVE;

        if (membership.status === Constants.MembershipStatus.ACTIVE && !again) {
            if (paymentPlan.type === Constants.PaymentPlanType.FREE) {
                return Response.json({ status: transactionSuccess });
            }
            if (
                membership.subscriptionId &&
                (paymentPlan.type === Constants.PaymentPlanType.EMI ||
                    paymentPlan.type === Constants.PaymentPlanType.SUBSCRIPTION)
            ) {
                if (
                    await paymentMethod?.validateSubscription(
                        membership.subscriptionId,
                    )
                ) {
                    return Response.json({ status: transactionSuccess });
                } else {
                    membership.status = Constants.MembershipStatus.EXPIRED;
                    await membership.save();
                    await endIncludedAccess(domain._id, membership);
                }
            }
        }

        if (paymentPlan.type === Constants.PaymentPlanType.FREE) {
            if (
                type === Constants.MembershipEntityType.COMMUNITY &&
                !(entity as Community).autoAcceptMembers
            ) {
                if (!joiningReason) {
                    return Response.json(
                        {
                            status: transactionFailed,
                            error: responses.joining_reason_missing,
                        },
                        { status: 400 },
                    );
                } else {
                    membership.joiningReason = joiningReason;
                }
            }

            await activateMembership(domain, membership, paymentPlan);

            return Response.json({
                status: transactionSuccess,
            });
        }

        if (!again) {
            membership.paymentPlanId = planId;
            membership.status = Constants.MembershipStatus.PENDING;
            membership.sessionId = generateUniqueId();
        }

        const invoiceId = generateUniqueId();
        const currencyISOCode = await paymentMethod?.getCurrencyISOCode();

        const metadata = {
            membershipId: membership.membershipId,
            invoiceId,
            currencyISOCode,
        };

        const paymentTracker = await paymentMethod!.initiate({
            metadata,
            paymentPlan,
            product: {
                id: id,
                title:
                    type === Constants.MembershipEntityType.COMMUNITY
                        ? (entity as Community)!.name
                        : (entity as Course)!.title,
                type,
            },
            origin,
            physical: physical
                ? { shipAu: physical.shipAu, shipWorld: physical.shipWorld ?? null, makingTime: physical.makingTime }
                : undefined,
            lines: priced
                ? lines.map((l) => ({ detail: l.chosen.map((c) => c.value).join(", ").slice(0, 120), unitPrice: l.unitPrice, quantity: l.quantity }))
                : undefined,
        });

        await InvoiceModel.create({
            domain: domain._id,
            invoiceId,
            membershipId: membership.membershipId,
            membershipSessionId: membership.sessionId,
            amount: priced
                ? linesTotal(lines)
                : paymentPlan.oneTimeAmount ||
                  paymentPlan.subscriptionMonthlyAmount ||
                  paymentPlan.subscriptionYearlyAmount ||
                  paymentPlan.emiAmount ||
                  0,
            ...(priced ? { items: lines } : {}),
            status: Constants.InvoiceStatus.PENDING,
            paymentProcessor: paymentMethod!.name,
            paymentProcessorEntityId: paymentTracker,
            currencyISOCode,
            ...(customOptions.length ? { customOptions } : {}),
        });

        if (!again) {
            membership.subscriptionId = undefined;
            membership.subscriptionMethod = undefined;
            await membership.save();
        }

        return Response.json({
            status: transactionInitiated,
            paymentTracker,
            metadata,
        });
    } catch (err: any) {
        error(`Error initiating payment: ${err.message}`, {
            domain: domainName,
            body,
            stack: err.stack,
        });
        return Response.json(
            { status: transactionFailed, error: err.message },
            { status: 500 },
        );
    }
}

export async function getDomain(domainName: string | null) {
    if (!domainName) return null;
    return await DomainModel.findOne<Domain>({ name: domainName });
}

export async function getUser(session: { user: { email: string } } | null, domainId: mongoose.Types.ObjectId) {
    if (!session) return null;
    return await User.findOne({
        email: session.user!.email,
        domain: domainId,
        active: true,
    });
}

async function getEntity(
    type: string,
    id: string,
    domainId: mongoose.Types.ObjectId,
) {
    if (type === Constants.MembershipEntityType.COMMUNITY) {
        return await CommunityModel.findOne<Community>({
            communityId: id,
            domain: domainId,
            deleted: false,
        });
    } else if (type === Constants.MembershipEntityType.COURSE) {
        return await CourseModel.findOne<Course>({
            courseId: id,
            domain: domainId,
        });
    }
    return null;
}

async function getPaymentPlan(
    domainId: mongoose.Types.ObjectId,
    planId: string,
) {
    return await PaymentPlanModel.findOne<PaymentPlan>({
        domain: domainId,
        planId,
        archived: false,
        internal: false,
    });
}
