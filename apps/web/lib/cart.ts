import type { PhysicalDetails } from "@/lib/product-details";
import { roundMoney } from "@courselit/utils";
import mongoose from "mongoose";
import { Constants } from "@courselit/common-models";
import CourseModel, { type InternalCourse } from "@models/Course";
import DomainModel from "@models/Domain";
import MembershipModel from "@models/Membership";
import PaymentPlanModel from "@models/PaymentPlan";
import {
    linesTotal,
    orderLines,
    soldOut,
    type OrderLine,
} from "@/lib/product-variants";
import { onSale } from "@/lib/proof";

export const MAX_CART_LINES = 20;

/** One line as the browser sent it: checked before anything in it is used. */
interface CartEntry {
    productId?: unknown;
    planId?: unknown;
    options?: string[];
    quantity?: number;
}

export interface PricedLine {
    // Position in the cart that was sent.
    index: number;
    productId: string;
    planId: string;
    title: string;
    slug: string;
    pageId: string;
    image: string;
    physical: boolean;
    chosen: { label: string; value: string }[];
    quantity: number;
    unitPrice: number;
    total: number;
    // Why this line cannot be bought; empty when it can.
    problem: string;
}

/** What one product in the cart becomes: one membership and one invoice. */
export interface CartProduct {
    productId: string;
    planId: string;
    title: string;
    physical: PhysicalDetails | null;
    lines: OrderLine[];
    amount: number;
}

export interface PricedCart {
    lines: PricedLine[];
    products: CartProduct[];
    subtotal: number;
    // Postage for the whole cart; null when nothing is posted (au) or something is not posted overseas (world).
    postageAu: number | null;
    postageWorld: number | null;
    ok: boolean;
}

/**
 * Postage for several posted items: "highest" charges the dearest item's postage once (one parcel), "sum" adds them up.
 * Overseas is offered only if every item can go overseas.
 */
export function cartPostage(
    items: { shipAu: number; shipWorld: number | null }[],
    mode: string,
): { au: number | null; world: number | null } {
    if (!items.length) return { au: null, world: null };
    const combine = (values: number[]) =>
        roundMoney(
            mode === "sum"
                ? values.reduce((a, b) => a + b, 0)
                : Math.max(...values),
        );
    const overseas = items.every(
        (i) => i.shipWorld !== null && i.shipWorld !== undefined,
    );
    return {
        au: combine(items.map((i) => Number(i.shipAu) || 0)),
        world: overseas
            ? combine(items.map((i) => Number(i.shipWorld) || 0))
            : null,
    };
}

/** The one-time price a product can be put in the cart with: its default plan if that is one, else the first. */
export async function cartPlan(
    domainId: mongoose.Types.ObjectId,
    course: Pick<InternalCourse, "courseId" | "defaultPaymentPlan">,
) {
    const plans = await PaymentPlanModel.find({
        domain: domainId,
        entityId: course.courseId,
        entityType: Constants.MembershipEntityType.COURSE,
        type: Constants.PaymentPlanType.ONE_TIME,
        archived: false,
        internal: false,
    });
    return (
        plans.find((p) => p.planId === course.defaultPaymentPlan) ??
        plans[0] ??
        null
    );
}

/** Prices a cart from the database. Nothing sent by the browser is trusted except which things were picked. */
export async function priceCart(
    domainId: mongoose.Types.ObjectId,
    raw: unknown,
    userId?: string,
): Promise<PricedCart> {
    const asked: CartEntry[] = (Array.isArray(raw) ? raw : []).slice(
        0,
        MAX_CART_LINES,
    );
    const lines: PricedLine[] = [];
    const products: CartProduct[] = [];

    const groups = new Map<string, { index: number; entry: CartEntry }[]>();
    asked.forEach((entry, index) => {
        const key = `${String(entry?.productId)}|${String(entry?.planId)}`;
        groups.set(key, [...(groups.get(key) ?? []), { index, entry }]);
    });

    const seenProducts = new Set<string>();
    for (const group of Array.from(groups.values())) {
        const productId = String(group[0].entry?.productId ?? "");
        const planId = String(group[0].entry?.planId ?? "");
        const course = await CourseModel.findOne({
            domain: domainId,
            courseId: productId,
            published: true,
        });
        const plan = course
            ? await PaymentPlanModel.findOne({
                  domain: domainId,
                  planId,
                  entityId: productId,
                  entityType: Constants.MembershipEntityType.COURSE,
                  type: Constants.PaymentPlanType.ONE_TIME,
                  archived: false,
                  internal: false,
              })
            : null;
        const physical = course?.details?.physical?.enabled
            ? course.details.physical
            : null;
        const price = plan?.oneTimeAmount ?? 0;

        let blocked = "";
        if (!course || !plan) blocked = "This is no longer available.";
        else if (seenProducts.has(productId))
            blocked = "This is in your cart twice. Remove one.";
        else if (physical && !onSale(physical))
            blocked = "This item is not on sale yet.";
        else if (physical && soldOut(physical))
            blocked = "Sorry, this item is sold out.";
        if (!blocked && userId) {
            const membership = await MembershipModel.findOne({
                domain: domainId,
                userId,
                entityId: productId,
                entityType: Constants.MembershipEntityType.COURSE,
            });
            if (membership?.status === Constants.MembershipStatus.REJECTED)
                blocked = "This cannot be bought with your account.";
            else if (
                !physical &&
                membership?.status === Constants.MembershipStatus.ACTIVE
            )
                blocked = "You already own this. It is under My content.";
        }
        seenProducts.add(productId);

        const mine: OrderLine[] = [];
        const rows: PricedLine[] = group.map(({ index, entry }, n) => {
            let problem = blocked;
            let line: OrderLine = {
                answers: [],
                chosen: [],
                quantity: 1,
                unitPrice: price,
            };
            if (!problem && physical) {
                try {
                    line = orderLines(physical, price, [
                        { options: entry.options, quantity: entry.quantity },
                    ])[0];
                } catch (e: any) {
                    problem = e.message;
                }
            } else if (!problem && n > 0) {
                problem = "This is in your cart twice. Remove one.";
            }
            if (!problem) mine.push(line);
            // A line that cannot be bought still says what was picked, so it can be put right.
            else if (physical)
                line = {
                    ...line,
                    quantity: Number(entry?.quantity) || 1,
                    chosen: (physical.options ?? [])
                        .map((o, i) => ({
                            label: String(o.label),
                            value: String(entry?.options?.[i] ?? "").slice(
                                0,
                                200,
                            ),
                        }))
                        .filter((c: { value: string }) => c.value),
                };
            return {
                index,
                productId,
                planId,
                title: course?.title ?? "Item",
                slug: course?.slug ?? "",
                pageId: course?.pageId ?? "",
                image:
                    course?.featuredImage?.thumbnail ||
                    course?.featuredImage?.file ||
                    "",
                physical: !!physical,
                chosen: line.chosen,
                quantity: line.quantity,
                unitPrice: line.unitPrice,
                total: roundMoney(line.unitPrice * line.quantity),
                problem,
            };
        });
        // Stock again for all the lines of one product together (two lines may want the same size).
        if (physical && mine.length === group.length) {
            try {
                orderLines(
                    physical,
                    price,
                    mine.map((l) => ({
                        options: l.answers,
                        quantity: l.quantity,
                    })),
                );
            } catch (e: any) {
                rows.forEach((row) => (row.problem = e.message));
                mine.length = 0;
            }
        }
        lines.push(...rows);
        if (course && mine.length === group.length) {
            products.push({
                productId,
                planId,
                title: course.title,
                physical,
                lines: mine,
                amount: physical ? linesTotal(mine) : price,
            });
        }
    }

    lines.sort((a, b) => a.index - b.index);
    const domain = await DomainModel.findById(domainId);
    const postage = cartPostage(
        products.flatMap((p) => (p.physical ? [p.physical] : [])),
        domain?.settings?.cartPostage || "highest",
    );
    return {
        lines,
        products,
        subtotal: roundMoney(products.reduce((sum, p) => sum + p.amount, 0)),
        postageAu: postage.au,
        postageWorld: postage.world,
        ok: lines.length > 0 && lines.every((l) => !l.problem),
    };
}
