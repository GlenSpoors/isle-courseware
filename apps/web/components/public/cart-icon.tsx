"use client";

import { useEffect, useState } from "react";
import NextLink from "next/link";
import { ShoppingCart } from "lucide-react";

/** The cart icon, shown only while there is something in the cart (kept in this browser by the shop pages). */
export default function CartIcon() {
    const [count, setCount] = useState(0);
    useEffect(() => {
        const read = () => {
            try {
                const entries = JSON.parse(localStorage.getItem("isle_cart") || "[]");
                setCount(entries.reduce((n: number, e: any) => n + (Number(e.quantity) || 0), 0));
            } catch {
                setCount(0);
            }
        };
        read();
        window.addEventListener("isle-cart", read);
        window.addEventListener("storage", read);
        return () => {
            window.removeEventListener("isle-cart", read);
            window.removeEventListener("storage", read);
        };
    }, []);
    if (!count) return null;
    return (
        <NextLink
            href="/cart"
            title="Cart"
            aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`}
            data-testid="dashboard-cart"
            className="relative flex h-9 w-9 items-center justify-center rounded-md hover:bg-accent"
        >
            <ShoppingCart className="h-4 w-4" />
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-black px-1 text-[10px] font-semibold leading-none text-white">
                {count}
            </span>
        </NextLink>
    );
}
