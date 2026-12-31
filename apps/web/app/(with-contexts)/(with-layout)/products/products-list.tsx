"use client";

import { CardGrid, CardSizeControl } from "@components/card-grid";

import { useMemo, useContext, useState } from "react";
import { PRODUCT_KINDS, kindLabel, kindOf, kindPlural } from "@/lib/product-kinds";
import { PaginationControls } from "@components/public/pagination";
import { Constants, Course, SiteInfo } from "@courselit/common-models";
import { useProducts } from "@/hooks/use-products";
import { BookOpen } from "lucide-react";
import { EmptyState } from "./empty-state";
import { ProductCard, ProductCardSkeleton } from "@courselit/page-blocks";
import { ProfileContext, SiteInfoContext } from "@components/contexts";
import { getPlanPrice, truncate } from "@ui-lib/utils";
import { Button, Subheader1 } from "@courselit/page-primitives";
import { getSymbolFromCurrency } from "@courselit/components-library";
import CardCartAction, { hasCartAction } from "@components/public/cart/card-cart-action";
import { ThemeStyle } from "@courselit/page-models";
const ITEMS_PER_PAGE = 9;

export function ProductsList({
    theme,
    page,
    itemsPerPage = ITEMS_PER_PAGE,
    brand = "",
    kind = "",
    onShowAll,
    onPageChange,
}: {
    // Only this kind of product (asked for in the address), and the way back to everything.
    kind?: string;
    onShowAll?: () => void;
    theme: ThemeStyle;
    page: number;
    brand?: string;
    itemsPerPage?: number;
    onPageChange: (page: number) => void;
}) {
    const siteinfo = useContext(SiteInfoContext);
    const { profile } = useContext(ProfileContext);
    const ownedIds = new Set<string>(
        ((profile as any)?.purchases ?? []).map((p: any) => p.courseId),
    );
    const filters = useMemo(
        () => [
            Constants.CourseType.COURSE.toUpperCase(),
            Constants.CourseType.MEDIA.toUpperCase(),
        ],
        [],
    );

    const { products: allProducts, loading, totalPages } = useProducts(
        page,
        itemsPerPage,
        filters,
        true,
        brand,
        kind,
    );
    // The brand is filtered on the server, so paging counts only that brand.
    const products = allProducts;

    const [kindFilter, setKindFilter] = useState("");
    // Kinds present on this page, in the usual order.
    const kindsHere = PRODUCT_KINDS.filter((item) =>
        products.some((product: Course) => kindOf(product) === item.value),
    );
    // "Free only" and "Hide owned" work on the products loaded for this page, like the kind buttons.
    const [freeOnly, setFreeOnly] = useState(false);
    const [hideOwned, setHideOwned] = useState(false);
    const shown = products
        .filter((product: Course) => !kindFilter || kindOf(product) === kindFilter)
        .filter((product: Course) => !freeOnly || isFree(product))
        .filter(
            (product: Course) => !hideOwned || !ownedIds.has(product.courseId),
        );
    // When any card has a cart button, the others keep its space, so every card is the same size.
    const anyCartAction = shown.some((product: Course) =>
        hasCartAction(product, ownedIds.has(product.courseId)),
    );

    if (!loading && totalPages === 0 && kind) {
        return (
            <div className="flex flex-col gap-4 items-center justify-center py-6 text-center" data-testid="no-products-of-kind">
                <BookOpen className="w-12 h-12 text-muted-foreground" />
                <Subheader1 theme={theme}>
                    No {kindPlural(kind)} yet.
                </Subheader1>
                <Button size="sm" theme={theme} onClick={onShowAll}>
                    See all products
                </Button>
            </div>
        );
    }

    if (!loading && totalPages === 0) {
        return <EmptyState />;
    }

    if (!loading && totalPages && products.length === 0) {
        return (
            <div className="flex flex-col gap-4 items-center justify-center py-6 text-center">
                <BookOpen className="w-12 h-12 text-muted-foreground" />
                <Subheader1 theme={theme}>This page is empty.</Subheader1>
                <Button size="sm" theme={theme} onClick={() => onPageChange(1)}>
                    Go to first page
                </Button>
            </div>
        );
    }

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                    className="flex flex-wrap gap-2"
                    role="group"
                    aria-label="Filter by kind"
                >
                    {kind && (
                        <>
                            <button
                                type="button"
                                aria-pressed={false}
                                className="rounded-md border border-black bg-white px-2.5 py-1 text-sm text-black hover:bg-neutral-200"
                                onClick={onShowAll}
                            >
                                All
                            </button>
                            <button type="button" aria-pressed={true} className="rounded-md border border-black bg-black px-2.5 py-1 text-sm text-white">
                                {kindLabel(kind)}
                            </button>
                        </>
                    )}
                    {!kind &&
                        kindsHere.length > 1 &&
                        [{ value: "", label: "All" }, ...kindsHere].map(
                            (item) => (
                                <button
                                    key={item.value || "all"}
                                    type="button"
                                    aria-pressed={kindFilter === item.value}
                                    className={`rounded-md border border-black px-2.5 py-1 text-sm ${kindFilter === item.value ? "bg-black text-white" : "bg-white text-black hover:bg-neutral-200"}`}
                                    onClick={() => setKindFilter(item.value)}
                                >
                                    {item.label}
                                </button>
                            ),
                        )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {[
                        {
                            label: "Free only",
                            on: freeOnly,
                            set: setFreeOnly,
                        },
                        ...(profile?.userId
                            ? [
                                  {
                                      label: "Hide owned",
                                      on: hideOwned,
                                      set: setHideOwned,
                                  },
                              ]
                            : []),
                    ].map((f) => (
                        <button
                            key={f.label}
                            type="button"
                            aria-pressed={f.on}
                            className={`rounded-md border border-black px-2.5 py-1 text-sm ${f.on ? "bg-black text-white" : "bg-white text-black hover:bg-neutral-200"}`}
                            onClick={() => f.set(!f.on)}
                        >
                            {f.label}
                        </button>
                    ))}
                    <CardSizeControl />
                </div>
            </div>
            <CardGrid>
                {loading
                    ? Array.from({ length: ITEMS_PER_PAGE }).map((_, index) => (
                          <ProductCardSkeleton
                              key={index}
                              theme={theme}
                              square
                          />
                      ))
                    : shown.map((product: Course) => (
                          <div key={product.courseId} className="flex flex-col gap-1">
                          <ProductCard
                              title={truncate(product.title, 50)}
                              user={{
                                  name: product.user.name || "",
                                  thumbnail: product.user.avatar?.thumbnail || "",
                              }}
                              image={
                                  product.featuredImage?.file ||
                                  "/courselit_backdrop_square.webp"
                              }
                              square
                              anchorY={product.featuredImageAnchor}
                              href={`/p/${product.pageId}`}
                              badgeChildren={
                                  ownedIds.has(product.courseId) && !(product as any).details?.physical?.enabled ? undefined : (product as any).details?.externalOnly ? (
                                      <span>Available elsewhere</span>
                                  ) : (
                                      getBadgeText(product, siteinfo)
                                  )
                              }
                              ownedNote={
                                  ownedIds.has(product.courseId) && !(product as any).details?.physical?.enabled
                                      ? "You own this"
                                      : undefined
                              }
                              badgeBelow={
                                  !(ownedIds.has(product.courseId) && !(product as any).details?.physical?.enabled) &&
                                  !(product as any).details?.externalOnly &&
                                  isFree(product)
                              }
                              theme={theme}
                          />
                          <CardCartAction
                              product={product}
                              owned={ownedIds.has(product.courseId)}
                              reserve={anyCartAction}
                          />
                          </div>
                      ))}
            </CardGrid>
            <PaginationControls
                currentPage={page}
                totalPages={Math.ceil(totalPages / itemsPerPage)}
                onPageChange={onPageChange}
            />
        </div>
    );
}

function isFree(course: Course) {
    const plan =
        course.paymentPlans?.find(
            (p) => p.planId === course.defaultPaymentPlan,
        ) ?? course.paymentPlans?.[0];
    if (!plan) return !(course.cost && course.cost > 0);
    return getPlanPrice(plan).amount === 0;
}

function getBadgeText(course: Course, siteinfo: SiteInfo) {
    const defaultPlan =
        course.paymentPlans?.find(
            (plan) => plan.planId === course.defaultPaymentPlan,
        ) ?? course.paymentPlans?.[0];

    if (!defaultPlan) {
        const amount = course.cost ?? 0;
        return (
            <>
                {getSymbolFromCurrency(siteinfo.currencyISOCode || "USD")}
                <span>{amount.toFixed(2)}</span>
            </>
        );
    }

    const { amount, period } = getPlanPrice(defaultPlan);

    if (amount === 0) {
        return <span>Get it free</span>;
    }

    return (
        <>
            {getSymbolFromCurrency(siteinfo.currencyISOCode || "USD")}
            <span>{amount.toFixed(2)}</span>
            <span className="ml-1">{period}</span>
        </>
    );
}
