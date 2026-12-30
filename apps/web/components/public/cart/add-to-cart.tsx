"use client";

import { useContext, useEffect, useState } from "react";
import Link from "next/link";
import { ShoppingCart } from "lucide-react";
import { getSymbolFromCurrency } from "@courselit/components-library";
import { AddressContext, SiteInfoContext } from "@components/contexts";
import {
    ItemChoices,
    linesIncomplete,
    type CheckoutPhysical,
    type ChoiceLine,
} from "@components/public/payments/item-choices";
import { addToCart, useCart } from "@/lib/cart-client";

interface Offer {
    available: boolean;
    planId: string;
    price: number;
    physical: CheckoutPhysical | null;
}

const button =
    "inline-flex items-center gap-2 rounded-md border border-black bg-black px-3 py-1.5 text-sm text-white hover:bg-neutral-800 disabled:opacity-40";

/**
 * "Add to cart" for a product with a one-time price, with the item's choices (size, colour, quantity) when it is
 * posted. Shows nothing for free products, subscriptions, or something already owned.
 */
export default function AddToCart({ courseId }: { courseId: string }) {
    const address = useContext(AddressContext);
    const siteinfo = useContext(SiteInfoContext);
    const { entries } = useCart();
    const [offer, setOffer] = useState<Offer | null>(null);
    const [line, setLine] = useState<ChoiceLine>({ answers: [], quantity: 1 });
    const [message, setMessage] = useState("");

    useEffect(() => {
        let cancelled = false;
        fetch(
            `${address.backend}/api/cart?id=${encodeURIComponent(courseId)}`,
        )
            .then((r) => r.json())
            .then((r) => !cancelled && setOffer(r))
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [address.backend, courseId]);

    if (!offer?.available) return null;

    const symbol =
        getSymbolFromCurrency(siteinfo.currencyISOCode || "AUD") || "$";
    const inCart =
        !offer.physical && entries.some((e) => e.productId === courseId);
    const add = () => {
        const problem = addToCart(
            {
                productId: courseId,
                planId: offer.planId,
                options: (offer.physical?.options ?? []).map(
                    (_, i) => line.answers[i] ?? "",
                ),
                quantity: offer.physical ? line.quantity : 1,
            },
            !!offer.physical,
        );
        setMessage(problem || "Added to your cart.");
    };

    return (
        <div
            className="mx-auto max-w-md px-4 py-3 text-foreground"
            data-testid="add-to-cart"
        >
            {offer.physical && (
                <ItemChoices
                    single
                    physical={offer.physical}
                    lines={[line]}
                    onChange={(lines) => {
                        setLine(lines[0]);
                        setMessage("");
                    }}
                    price={offer.price}
                    symbol={symbol}
                />
            )}
            <div className="flex flex-wrap items-center justify-center gap-3">
                {!offer.physical && (
                    <strong>
                        {symbol}
                        {offer.price.toFixed(2)}
                    </strong>
                )}
                {inCart ? (
                    <span className="text-sm">In your cart.</span>
                ) : (
                    <button
                        type="button"
                        className={button}
                        disabled={linesIncomplete(
                            offer.physical ?? undefined,
                            [line],
                        )}
                        onClick={add}
                    >
                        <ShoppingCart className="h-4 w-4" /> Add to cart
                    </button>
                )}
                {(inCart || entries.length > 0) && (
                    <Link className="text-sm underline" href="/cart">
                        View cart
                    </Link>
                )}
            </div>
            <p role="status" className="mt-1 text-center text-sm">
                {message}
            </p>
        </div>
    );
}
