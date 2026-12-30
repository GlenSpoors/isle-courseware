"use client";

import { CardGrid, CardSizeControl } from "@components/card-grid";

import { useContext, useMemo } from "react";
import { BlogContentCard } from "./content-card";
import { EmptyState } from "./empty-state";
import { PaginationControls } from "@components/public/pagination";
import { Constants, Course } from "@courselit/common-models";
import { useProducts } from "@/hooks/use-products";
import { ProductCardSkeleton } from "@courselit/page-blocks";
import { ThemeContext } from "@components/contexts";
import { FileText } from "lucide-react";
import { Button, Subheader1 } from "@courselit/page-primitives";

const ITEMS_PER_PAGE = 9;

export function BlogsList({
    page,
    itemsPerPage = ITEMS_PER_PAGE,
    onPageChange,
    tag = "",
}: {
    tag?: string;
    page: number;
    itemsPerPage?: number;
    onPageChange: (page: number) => void;
}) {
    const { theme: uiTheme } = useContext(ThemeContext);
    const { theme } = uiTheme;

    const filters = useMemo(
        () => [Constants.CourseType.BLOG.toUpperCase()],
        [],
    );
    const { products, loading, totalPages } = useProducts(
        page,
        itemsPerPage,
        filters,
        true,
        "",
        "",
        tag ? [tag] : [],
    );

    if (!loading && totalPages === 0) {
        return <EmptyState />;
    }

    if (!loading && totalPages && products.length === 0) {
        return (
            <div className="flex flex-col gap-4 items-center justify-center py-6 text-center">
                <FileText className="w-12 h-12 text-muted-foreground" />
                <Subheader1 theme={theme}>This page is empty.</Subheader1>
                <Button size="sm" theme={theme} onClick={() => onPageChange(1)}>
                    Go to first page
                </Button>
            </div>
        );
    }

    return (
        <div className="space-y-3">
            <div className="flex justify-end"><CardSizeControl /></div>
            <CardGrid>
                {loading
                    ? Array.from({ length: ITEMS_PER_PAGE }).map((_, index) => (
                          <ProductCardSkeleton key={index} theme={theme} />
                      ))
                    : products.map((product: Course) => (
                          <BlogContentCard
                              key={product.courseId}
                              product={product}
                          />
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
