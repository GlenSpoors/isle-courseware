"use client";

import { PRODUCT_KINDS, kindLabel, kindOf } from "@/lib/product-kinds";
import DashboardContent from "@components/admin/dashboard-content";
import { SiteInfoContext } from "@components/contexts";
import { Constants, Course, UIConstants } from "@courselit/common-models";
import {
    BTN_NEW_PRODUCT,
    MANAGE_COURSES_PAGE_HEADING,
} from "@ui-config/strings";
import Link from "next/link";
import { CardGrid, CardSizeControl } from "@components/card-grid";
import { useContext, useCallback, useMemo } from "react";
import { Button } from "@components/ui/button";
import {
    ContentCard,
    ContentCardContent,
    ContentCardImage,
    ContentCardHeader,
    Badge,
    getSymbolFromCurrency,
} from "@courselit/components-library";
import {
    Download,
    BookOpen,
    Users,
    Eye,
    EyeOff,
    CheckCircle,
    CircleDashed,
} from "lucide-react";
import { PaginationControls } from "@components/public/pagination";
import { useProducts } from "@/hooks/use-products";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@components/ui/tooltip";
import { useSearchParams } from "next/navigation";
import { useRouter } from "next/navigation";
import { EmptyState } from "@/app/(with-contexts)/(with-layout)/products/empty-state";
import Resources from "@components/resources";
import { SkeletonCard } from "@components/skeleton-card";

const ITEMS_PER_PAGE = 9;

const { permissions } = UIConstants;

const breadcrumbs = [{ label: MANAGE_COURSES_PAGE_HEADING, href: "#" }];

type DashboardCourse = Course & {
    privacy?: string;
    published?: boolean;
    sales?: number;
    customers?: number;
};

function ProductCard({ product }: { product: DashboardCourse }) {
    const siteinfo = useContext(SiteInfoContext);

    return (
        <ContentCard href={`/dashboard/product/${product.courseId}`}>
            <ContentCardImage
                src={
                    product.featuredImage?.file ||
                    "/courselit_backdrop_square.webp"
                }
                alt={product.title}
                square
                anchorY={product.featuredImageAnchor}
            />
            <ContentCardContent>
                <ContentCardHeader>{product.title}</ContentCardHeader>
                <div className="flex items-center justify-between gap-2 mb-4">
                    <Badge variant="outline">
                        {kindOf(product) === "course" ? (
                            <BookOpen className="h-4 w-4 mr-1" />
                        ) : (
                            <Download className="h-4 w-4 mr-1" />
                        )}
                        {kindLabel(kindOf(product))}
                    </Badge>
                    <div className="flex items-center gap-2">
                        <TooltipProvider>
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    {product.privacy?.toLowerCase() ===
                                    Constants.ProductAccessType.PUBLIC ? (
                                        <Eye className="h-4 w-4 text-muted-foreground" />
                                    ) : (
                                        <EyeOff className="h-4 w-4 text-muted-foreground" />
                                    )}
                                </TooltipTrigger>
                                <TooltipContent>
                                    {product.privacy?.toLowerCase() ===
                                    Constants.ProductAccessType.PUBLIC
                                        ? "Public"
                                        : "Hidden"}
                                </TooltipContent>
                            </Tooltip>
                        </TooltipProvider>
                        <TooltipProvider>
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    {product.published ? (
                                        <CheckCircle className="h-4 w-4 text-muted-foreground" />
                                    ) : (
                                        <CircleDashed className="h-4 w-4 text-muted-foreground" />
                                    )}
                                </TooltipTrigger>
                                <TooltipContent>
                                    {product.published ? "Published" : "Draft"}
                                </TooltipContent>
                            </Tooltip>
                        </TooltipProvider>
                    </div>
                </div>
                <div className="flex items-center justify-between gap-2 text-sm">
                    <div className="flex items-center text-muted-foreground">
                        <span>
                            <span className="text-base">
                                {getSymbolFromCurrency(
                                    siteinfo.currencyISOCode || "USD",
                                )}{" "}
                            </span>
                            {(product.sales ?? 0).toLocaleString()} sales
                        </span>
                    </div>
                    <div className="flex items-center text-muted-foreground">
                        <Users className="h-4 w-4 mr-2" />
                        <span>
                            {(product.customers ?? 0).toLocaleString()}{" "}
                            customers
                        </span>
                    </div>
                </div>
            </ContentCardContent>
        </ContentCard>
    );
}

function SkeletonGrid() {
    return (
        <CardGrid>
            {[...Array(6)].map((_, index) => (
                <SkeletonCard key={index} />
            ))}
        </CardGrid>
    );
}

export default function Page() {
    const searchParams = useSearchParams();
    const page = parseInt(searchParams?.get("page") || "1");
    const kindFilter = searchParams?.get("kind") || "";
    const brandFilter = searchParams?.get("brand") || "";
    const router = useRouter();

    // Everything is loaded at once so the kind and brand filters (as in My Content) can
    // work across all products; the pages are cut here.
    const { products: allProducts, loading } = useProducts(
        1,
        1000,
        useMemo(() => ["COURSE", "DOWNLOAD"], []),
    );

    // Kinds that exist, in the usual order, and the brands in use.
    const kindsHere = PRODUCT_KINDS.filter((item) =>
        allProducts.some((product: Course) => kindOf(product) === item.value),
    );
    const brands = useMemo(
        () =>
            Array.from(
                new Set(
                    allProducts
                        .map((product: any) => product.brand as string)
                        .filter(Boolean),
                ),
            ).sort() as string[],
        [allProducts],
    );
    const filtered = allProducts.filter(
        (product: any) =>
            (!kindFilter || kindOf(product) === kindFilter) &&
            (!brandFilter || product.brand === brandFilter),
    );
    const totalPages = filtered.length;
    const products = filtered.slice(
        (page - 1) * ITEMS_PER_PAGE,
        page * ITEMS_PER_PAGE,
    );

    const go = useCallback(
        (next: { page?: number; kind?: string; brand?: string }) => {
            const kind = next.kind ?? kindFilter;
            const brand = next.brand ?? brandFilter;
            const params = new URLSearchParams();
            if (next.page && next.page > 1) params.set("page", String(next.page));
            if (kind) params.set("kind", kind);
            if (brand) params.set("brand", brand);
            router.push(`/dashboard/products?${params.toString()}`);
        },
        [router, kindFilter, brandFilter],
    );

    const handlePageChange = useCallback(
        (value: number) => go({ page: value }),
        [go],
    );

    return (
        <DashboardContent
            breadcrumbs={breadcrumbs}
            permissions={[
                permissions.manageAnyCourse,
                permissions.manageCourse,
            ]}
        >
            {/* <Products address={address} loading={false} siteinfo={siteinfo} /> */}
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h1 className="text-3xl font-semibold">
                    {MANAGE_COURSES_PAGE_HEADING}
                </h1>
                <div className="flex gap-2">
                    <Link href="/dashboard/products/review">
                        <Button variant="outline">Review all</Button>
                    </Link>
                    <Link href="/dashboard/products/new">
                        <Button>{BTN_NEW_PRODUCT}</Button>
                    </Link>
                </div>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                    <div
                        className="flex flex-wrap gap-2"
                        role="group"
                        aria-label="Filter by kind"
                    >
                        {kindsHere.length > 1 &&
                            [{ value: "", label: "All" }, ...kindsHere].map(
                                (item) => (
                                    <button
                                        key={item.value || "all"}
                                        type="button"
                                        aria-pressed={kindFilter === item.value}
                                        className={`rounded-md border border-black px-2.5 py-1 text-sm ${kindFilter === item.value ? "bg-black text-white" : "bg-white text-black hover:bg-neutral-200"}`}
                                        onClick={() => go({ kind: item.value, page: 1 })}
                                    >
                                        {item.label}
                                    </button>
                                ),
                            )}
                    </div>
                    {brands.length > 0 && (
                        <select
                            aria-label="Filter by brand"
                            className="h-8 rounded border border-black bg-white px-2 text-sm text-black"
                            value={brandFilter}
                            onChange={(event) =>
                                go({ brand: event.target.value, page: 1 })
                            }
                        >
                            <option value="">All brands</option>
                            {brands.map((brand) => (
                                <option key={brand} value={brand}>
                                    {brand}
                                </option>
                            ))}
                        </select>
                    )}
                </div>
                <CardSizeControl />
            </div>
            {loading ? (
                <SkeletonGrid />
            ) : (
                <>
                    {totalPages > 0 && (
                        <CardGrid>
                            {products.map((product: DashboardCourse) => (
                                <ProductCard
                                    key={product.courseId}
                                    product={product}
                                />
                            ))}
                        </CardGrid>
                    )}
                    {totalPages === 0 && <EmptyState publicView={false} />}
                </>
            )}
            {totalPages > 0 && (
                <PaginationControls
                    currentPage={page}
                    totalPages={Math.ceil(totalPages / ITEMS_PER_PAGE)}
                    onPageChange={handlePageChange}
                />
            )}

            <Resources
                links={[
                    {
                        href: "https://docs.courselit.app/courses/introduction/",
                        text: "Create a course",
                    },
                    {
                        href: "https://docs.courselit.app/downloads/introduction/",
                        text: "Create a digital download",
                    },
                ]}
            />
        </DashboardContent>
    );
}
