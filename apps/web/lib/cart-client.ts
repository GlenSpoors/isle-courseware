"use client";

import { useEffect, useState } from "react";
import { MAX_QUANTITY } from "@/lib/product-variants";

/**
 * The shopping cart, kept in this browser (so it works before signing in). It holds only what was picked: the server
 * works out every price, and checks stock, when the cart is shown and again at checkout.
 */
export interface CartEntry {
    productId: string;
    planId: string;
    // One answer per option of a physical item, in the options' order.
    options: string[];
    quantity: number;
}

// The site header reads the same key to show the number of items (packages/page-blocks, header widget).
export const CART_KEY = "isle_cart";
export const CART_EVENT = "isle-cart";
export const MAX_CART_LINES = 20;

export const sameEntry = (a: CartEntry, b: CartEntry) =>
    a.productId === b.productId &&
    a.planId === b.planId &&
    JSON.stringify(a.options) === JSON.stringify(b.options);

export function readCart(): CartEntry[] {
    try {
        const stored = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
        return Array.isArray(stored)
            ? stored.filter(
                  (e) =>
                      typeof e?.productId === "string" &&
                      typeof e?.planId === "string" &&
                      Array.isArray(e.options) &&
                      Number.isInteger(e.quantity) &&
                      e.quantity > 0,
              )
            : [];
    } catch {
        return [];
    }
}

export function writeCart(entries: CartEntry[]) {
    try {
        localStorage.setItem(CART_KEY, JSON.stringify(entries));
    } catch {
        // A browser that refuses storage simply has no cart.
    }
    window.dispatchEvent(new Event(CART_EVENT));
}

/**
 * Adds to the cart. The same thing twice raises the quantity of a physical item; anything else is only ever there
 * once. Returns a message when it could not be added.
 */
export function addToCart(entry: CartEntry, countable: boolean): string {
    const entries = readCart();
    const at = entries.findIndex((e) => sameEntry(e, entry));
    if (at >= 0) {
        if (!countable) return "It is already in your cart.";
        const quantity = Math.min(
            MAX_QUANTITY,
            entries[at].quantity + entry.quantity,
        );
        if (quantity === entries[at].quantity)
            return `At most ${MAX_QUANTITY} of one item.`;
        entries[at] = { ...entries[at], quantity };
    } else {
        if (entries.length >= MAX_CART_LINES)
            return "Your cart is full. Check out first.";
        entries.push(entry);
    }
    writeCart(entries);
    return "";
}

/** The cart, kept up to date (also when changed in another tab). `ready` is false until it has been read. */
export function useCart() {
    const [entries, setEntries] = useState<CartEntry[]>([]);
    const [ready, setReady] = useState(false);
    useEffect(() => {
        const load = () => {
            setEntries(readCart());
            setReady(true);
        };
        load();
        window.addEventListener(CART_EVENT, load);
        window.addEventListener("storage", load);
        return () => {
            window.removeEventListener(CART_EVENT, load);
            window.removeEventListener("storage", load);
        };
    }, []);
    return { entries, ready };
}
