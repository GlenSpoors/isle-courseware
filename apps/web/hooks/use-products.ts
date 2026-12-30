import { Course } from "@courselit/common-models";
import { useState, useEffect } from "react";
import { useGraphQLFetch } from "./use-graphql-fetch";

export function useProducts(
    page: number,
    itemsPerPage: number,
    filter?: string[],
    publicView: boolean = false,
    brand: string = "",
    kind: string = "",
    tags: string[] = [],
) {
    const [products, setProducts] = useState<Course[]>([]);
    const [loading, setLoading] = useState(true);
    const [totalPages, setTotalPages] = useState(1);
    const fetch = useGraphQLFetch();
    // Callers often pass a fresh array each render; depend on its contents, not its identity,
    // or the effect re-runs (and re-fetches) forever.
    const filterKey = filter?.join(",") ?? "";
    const tagKey = tags.join(",");

    useEffect(() => {
        const fetchProducts = async () => {
            const query = `
            query ($page: Int, $limit: Int, $filter: [CourseFilters], $publicView: Boolean, $brand: String, $kind: String, $tags: [String]) {
                products: getProducts(page: $page, limit: $limit, filterBy: $filter, tags: $tags, publicView: $publicView, brand: $brand, kind: $kind) {
                    title
                    courseId
                    sales
                    customers
                    featuredImage {
                        thumbnail
                        file
                    }
                    featuredImageAnchor
                    tags
                    pageId
                    type
                    kind
                    brand
                    details
                    published
                    paymentPlans {
                        planId
                        name
                        type
                        oneTimeAmount
                        emiAmount
                        emiTotalInstallments
                        subscriptionMonthlyAmount
                        subscriptionYearlyAmount
                    }
                    defaultPaymentPlan
                    user {
                        name
                        avatar {
                            thumbnail
                        }
                    }
                    privacy
                    slug
                },
                totalProducts: getProductsCount(filterBy: $filter, tags: $tags, publicView: $publicView, brand: $brand, kind: $kind)
            }`;
            try {
                setLoading(true);
                const fetchRequest = fetch
                    .setPayload({
                        query,
                        variables: {
                            page,
                            limit: itemsPerPage,
                            filter,
                            publicView,
                            brand: brand || undefined,
                            kind: kind || undefined,
                            tags: tags.length ? tags : undefined,
                        },
                    })
                    .build();
                const response = await fetchRequest.exec();
                if (response.products) {
                    setProducts(response.products);
                    setTotalPages(response.totalProducts);
                }
            } catch (e) {
            } finally {
                setLoading(false);
            }
        };

        fetchProducts();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [page, itemsPerPage, filterKey, publicView, brand, kind, tagKey, fetch]);

    return { products, loading, totalPages };
}
