import { NextRequest } from "next/server";
import CourseModel from "@models/Course";
import MembershipModel from "@models/Membership";
import { Constants } from "@courselit/common-models";
import { auth } from "@/auth";
import { cartPlan, priceCart } from "@/lib/cart";
import { onSale } from "@/lib/proof";
import { error } from "@/services/logger";
import { getDomain, getUser } from "../payment/initiate/route";

async function context(req: NextRequest) {
    const domain: any = await getDomain(req.headers.get("domain"));
    if (!domain) return null;
    const session = await auth.api.getSession({ headers: req.headers });
    const user = await getUser(session, domain._id);
    return { domain, user };
}

/** Whether one product can go in the cart, and what a buyer chooses for it. */
export async function GET(req: NextRequest) {
    try {
        const here = await context(req);
        if (!here)
            return Response.json({ available: false }, { status: 404 });
        const id = new URL(req.url).searchParams.get("id") || "";
        const course: any = await (CourseModel as any).findOne({
            domain: here.domain._id,
            courseId: id,
            published: true,
        });
        const plan = course ? await cartPlan(here.domain._id, course) : null;
        if (!course || !plan || !(plan.oneTimeAmount > 0)) {
            return Response.json({ available: false });
        }
        const physical = course.details?.physical?.enabled
            ? course.details.physical
            : null;
        if (physical && !onSale(physical))
            return Response.json({ available: false });
        const owned =
            !!here.user &&
            !!(await (MembershipModel as any).exists({
                domain: here.domain._id,
                userId: here.user.userId,
                entityId: id,
                entityType: Constants.MembershipEntityType.COURSE,
                status: Constants.MembershipStatus.ACTIVE,
            }));
        return Response.json({
            available: !(owned && !physical),
            planId: plan.planId,
            price: plan.oneTimeAmount,
            title: course.title,
            // Only what the buyer needs to choose (never the printer or proof details).
            physical: physical
                ? {
                      options: physical.options ?? [],
                      variants: physical.variants ?? [],
                      stock: physical.stock ?? null,
                      shipAu: physical.shipAu,
                      shipWorld: physical.shipWorld ?? null,
                  }
                : null,
        });
    } catch (e: any) {
        error(`Could not describe a product for the cart: ${e.message}`);
        return Response.json({ available: false }, { status: 500 });
    }
}

/** The cart with today's prices, stock and postage. Works signed out. */
export async function POST(req: NextRequest) {
    try {
        const here = await context(req);
        if (!here)
            return Response.json(
                { message: "Domain not found" },
                { status: 404 },
            );
        const body = await req.json();
        const cart = await priceCart(
            here.domain._id,
            body?.items,
            here.user?.userId,
        );
        const { products, ...shown } = cart;
        return Response.json(shown);
    } catch (e: any) {
        error(`Could not price a cart: ${e.message}`);
        return Response.json(
            { message: "The cart could not be priced." },
            { status: 500 },
        );
    }
}
