"use client";

import Link from "next/link";
import { ShoppingCart } from "lucide-react";
import { Constants, Course } from "@courselit/common-models";
import { addToCart, useCart } from "@/lib/cart-client";

const style =
    "flex w-full items-center justify-center gap-2 rounded-md border border-black bg-white px-2 py-1 text-sm text-black hover:bg-neutral-200";

function cartPlan(product: Course) {
    const plans = (product.paymentPlans ?? []).filter(
        (p) => p.type === Constants.PaymentPlanType.ONE_TIME,
    );
    return plans.find((p) => p.planId === product.defaultPaymentPlan) ?? plans[0];
}

/** Whether a card shows a cart button under it (see below). */
export function hasCartAction(product: Course, owned: boolean): boolean {
    const details = (product as any).details;
    const physical = !!details?.physical?.enabled;
    return !!cartPlan(product)?.oneTimeAmount && !details?.externalOnly && !(owned && !physical);
}

/**
 * Under a product card: add it to the cart, or go and choose its size, colour and so on. With `reserve`, a card that has no button
 * keeps an empty space of the same height, so its card is the same size as the cards that have one.
 */
export default function CardCartAction({
    product,
    owned,
    reserve = false,
}: {
    product: Course;
    owned: boolean;
    reserve?: boolean;
}) {
    const { entries } = useCart();
    const details = (product as any).details;
    const physical = !!details?.physical?.enabled;
    const plan = cartPlan(product);
    if (!hasCartAction(product, owned))
        return reserve ? (
            <div aria-hidden="true" className={`${style} invisible`}>
                <ShoppingCart className="h-4 w-4" /> &nbsp;
            </div>
        ) : null;
    if (!plan) return null;

    if (physical) {
        return (
            <Link className={style} href={`/p/${product.pageId}`}>
                Choose options
            </Link>
        );
    }
    if (entries.some((e) => e.productId === product.courseId)) {
        return (
            <Link className={style} href="/cart">
                In your cart: view
            </Link>
        );
    }
    return (
        <button
            type="button"
            className={style}
            aria-label={`Add ${product.title} to cart`}
            onClick={() =>
                addToCart(
                    {
                        productId: product.courseId,
                        planId: plan.planId,
                        options: [],
                        quantity: 1,
                    },
                    false,
                )
            }
        >
            <ShoppingCart className="h-4 w-4" /> Add to cart
        </button>
    );
}
