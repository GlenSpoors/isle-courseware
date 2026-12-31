"use client";

import { countryOf, taxOf } from "@courselit/utils";
import { useContext, useEffect, useState } from "react";
import Link from "next/link";
import { loadStripe } from "@stripe/stripe-js";
import { getSymbolFromCurrency } from "@courselit/components-library";
import { Button, Header1, Section, Text1 } from "@courselit/page-primitives";
import {
    AddressContext,
    ProfileContext,
    SiteInfoContext,
    ThemeContext,
} from "@components/contexts";
import { LoginForm } from "@components/public/payments/login-form";
import { TermsTick, useTerms } from "@components/public/terms-tick";
import { useCart, writeCart } from "@/lib/cart-client";
import { MAX_QUANTITY } from "@/lib/product-variants";

interface Line {
    index: number;
    productId: string;
    title: string;
    pageId: string;
    image: string;
    physical: boolean;
    chosen: { label: string; value: string }[];
    quantity: number;
    unitPrice: number;
    total: number;
    problem: string;
}

interface Priced {
    lines: Line[];
    subtotal: number;
    postageAu: number | null;
    postageWorld: number | null;
    ok: boolean;
}

export default function CartPage() {
    const address = useContext(AddressContext);
    const siteinfo = useContext(SiteInfoContext);
    const { profile } = useContext(ProfileContext);
    const { theme } = useContext(ThemeContext);
    const { entries, ready } = useCart();
    // The prices, and the cart they were worked out for.
    const [priced, setPriced] = useState<{ cart: Priced; of: string } | null>(
        null,
    );
    const [error, setError] = useState("");
    const [signedIn, setSignedIn] = useState(false);
    const [busy, setBusy] = useState(false);
    const isIn = signedIn || !!profile?.userId;
    const key = JSON.stringify(entries);
    // The terms box, when the owner asks for it; the server checks it again.
    const { terms, again: termsAgain } = useTerms(address.backend);
    const [ticked, setTicked] = useState(false);

    useEffect(() => {
        if (!ready || !entries.length) return;
        let cancelled = false;
        setError("");
        fetch(`${address.backend}/api/cart`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ items: entries }),
        })
            .then(async (r) => {
                const body = await r.json();
                if (!r.ok) throw new Error(body.message);
                if (!cancelled) setPriced({ cart: body, of: key });
            })
            .catch((e) => !cancelled && setError(e.message));
        return () => {
            cancelled = true;
        };
    }, [ready, key, isIn, address.backend]);

    const symbol =
        getSymbolFromCurrency(siteinfo.currencyISOCode || "AUD") || "$";
    const home = countryOf(siteinfo);
    const tax = taxOf(siteinfo);
    const money = (n: number) => `${symbol}${n.toFixed(2)}`;
    const cart = priced?.of === key ? priced.cart : null;

    const remove = (index: number) =>
        writeCart(entries.filter((_, i) => i !== index));
    const setQuantity = (index: number, quantity: number) =>
        writeCart(
            entries.map((e, i) => (i === index ? { ...e, quantity } : e)),
        );

    const checkout = async () => {
        setBusy(true);
        setError("");
        try {
            const r = await fetch(`${address.backend}/api/cart/checkout`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    items: entries,
                    origin: address.frontend,
                    acceptTerms: ticked ? terms?.version : undefined,
                }),
            });
            const body = await r.json();
            if (body.status !== "initiated")
                throw new Error(body.error || "Checkout did not start.");
            const stripe = await loadStripe(siteinfo.stripeKey as string);
            const result = await stripe!.redirectToCheckout({
                sessionId: body.paymentTracker,
            });
            if (result.error) throw new Error(result.error.message);
        } catch (e: any) {
            setError(e.message);
            setBusy(false);
            // The terms may have been switched on, or changed, while this page was open.
            void termsAgain();
        }
    };

    return (
        <Section theme={theme.theme}>
            <div
                className="mx-auto flex w-full max-w-3xl flex-col gap-4 text-foreground"
                data-testid="cart"
            >
                <Header1 theme={theme.theme}>Your cart</Header1>
                {ready && entries.length === 0 && (
                    <>
                        <Text1 theme={theme.theme}>Your cart is empty.</Text1>
                        <Link className="underline" href="/products">
                            Browse products
                        </Link>
                    </>
                )}
                {entries.length > 0 && !cart && !error && (
                    <Text1 theme={theme.theme}>Working out prices…</Text1>
                )}
                {cart && entries.length > 0 && (
                    <>
                        <ul className="divide-y border-y">
                            {cart.lines.map((line) => (
                                <li
                                    key={line.index}
                                    className="flex gap-3 py-3"
                                    data-testid="cart-line"
                                >
                                    {line.image && (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img
                                            src={line.image}
                                            alt=""
                                            className="h-16 w-16 flex-none rounded object-cover"
                                        />
                                    )}
                                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                                        {line.pageId ? (
                                            <Link
                                                className="font-semibold"
                                                href={`/p/${line.pageId}`}
                                            >
                                                {line.title}
                                            </Link>
                                        ) : (
                                            <span className="font-semibold">
                                                {line.title}
                                            </span>
                                        )}
                                        {line.chosen.map((c) => (
                                            <span
                                                key={c.label}
                                                className="text-sm text-muted-foreground"
                                            >
                                                {c.label}: {c.value}
                                            </span>
                                        ))}
                                        {line.problem && (
                                            <span
                                                role="alert"
                                                className="text-sm font-medium text-red-700"
                                            >
                                                {line.problem}
                                            </span>
                                        )}
                                        <div className="flex flex-wrap items-center gap-3 text-sm">
                                            {line.physical ? (
                                                <label className="flex items-center gap-1">
                                                    Quantity
                                                    <select
                                                        aria-label={`Quantity of ${line.title}`}
                                                        className="rounded border border-black bg-white p-1 text-black"
                                                        value={
                                                            entries[line.index]
                                                                ?.quantity ?? 1
                                                        }
                                                        onChange={(e) =>
                                                            setQuantity(
                                                                line.index,
                                                                Number(
                                                                    e.target
                                                                        .value,
                                                                ),
                                                            )
                                                        }
                                                    >
                                                        {Array.from(
                                                            {
                                                                length: MAX_QUANTITY,
                                                            },
                                                            (_, n) => n + 1,
                                                        ).map((n) => (
                                                            <option
                                                                key={n}
                                                                value={n}
                                                            >
                                                                {n}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </label>
                                            ) : null}
                                            <button
                                                type="button"
                                                className="underline"
                                                onClick={() =>
                                                    remove(line.index)
                                                }
                                            >
                                                Remove
                                            </button>
                                        </div>
                                    </div>
                                    {!line.problem && (
                                        <div className="text-right">
                                            <div className="font-semibold">
                                                {money(line.total)}
                                            </div>
                                            {line.quantity > 1 && (
                                                <div className="text-xs text-muted-foreground">
                                                    {money(line.unitPrice)} each
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </li>
                            ))}
                        </ul>
                        <div
                            className="ml-auto w-full max-w-xs space-y-1 text-sm"
                            data-testid="cart-totals"
                        >
                            <div className="flex justify-between">
                                <span>Items</span>
                                <span>{money(cart.subtotal)}</span>
                            </div>
                            {cart.postageAu !== null && (
                                <>
                                    <div className="flex justify-between">
                                        <span>Postage within {home.name}</span>
                                        <span>{money(cart.postageAu)}</span>
                                    </div>
                                    <div className="text-muted-foreground">
                                        {cart.postageWorld === null
                                            ? `Posted within ${home.name} only.`
                                            : `Overseas postage: ${money(cart.postageWorld)} (chosen at payment).`}
                                    </div>
                                </>
                            )}
                            <div className="flex justify-between border-t pt-1 text-base font-semibold">
                                <span>Total</span>
                                <span>
                                    {money(
                                        cart.subtotal + (cart.postageAu ?? 0),
                                    )}
                                </span>
                            </div>
                            <div className="text-muted-foreground">
                                {tax ? `Prices include ${tax.name}. ` : ""}A
                                discount code can be entered on the payment
                                page.
                            </div>
                        </div>
                        {!isIn && (
                            <div className="space-y-2">
                                <Text1 theme={theme.theme}>
                                    Sign in or enter your email to check out.
                                    Your cart stays as it is.
                                </Text1>
                                <LoginForm
                                    onLoginComplete={() => setSignedIn(true)}
                                />
                            </div>
                        )}
                        {terms?.on && (
                            <div className="ml-auto w-full max-w-xs">
                                <TermsTick
                                    wording={terms.wording}
                                    ticked={ticked}
                                    onChange={setTicked}
                                />
                            </div>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <Link className="underline" href="/products">
                                Keep shopping
                            </Link>
                            <Button
                                theme={theme.theme}
                                disabled={
                                    !isIn ||
                                    !cart.ok ||
                                    busy ||
                                    (terms?.on && !ticked)
                                }
                                onClick={checkout}
                            >
                                {busy ? "Working..." : "Check out"}
                            </Button>
                        </div>
                    </>
                )}
                {error && (
                    <p role="alert" className="font-medium text-red-700">
                        {error}
                    </p>
                )}
            </div>
        </Section>
    );
}
