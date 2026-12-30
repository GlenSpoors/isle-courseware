"use client";

import { useState, useEffect, useContext } from "react";
import type { ContentItem } from "@/components/admin/my-content/content";
import { AddressContext, ProfileContext } from "@components/contexts";
import { FetchBuilder } from "@courselit/utils";
import { MembershipEntityType } from "@courselit/common-models";
import { CardGrid, CardSizeControl } from "@components/card-grid";
import { PRODUCT_KINDS, isResource, kindOf } from "@/lib/product-kinds";
import { useRouter } from "next/navigation";
import { MyContentCard } from "@components/admin/my-content/content-card";
import { SkeletonCard } from "@components/skeleton-card";
import AdminEmptyState from "@components/admin/empty-state";
import {
    MY_CONTENT_BROWSE_PRODUCTS,
} from "@ui-config/strings";

function ContentGrid({ items }: { items: ContentItem[] }) {
    return (
        <CardGrid>
            {items.map((item) => (
                <MyContentCard key={item.entity.id} item={item} />
            ))}
        </CardGrid>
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

export default function MyContentView({
    type,
    group = "auto",
}: {
    type: MembershipEntityType;
    // Courses and media have their own pages; "auto" goes to whichever the member has (courses first).
    group?: "courses" | "media" | "auto";
}) {
    const router = useRouter();
    const [data, setData] = useState<ContentItem[]>([]);
    const [loading, setLoading] = useState(true);
    const { profile } = useContext(ProfileContext);
    const address = useContext(AddressContext);
    const userId = profile?.userId;

    useEffect(() => {
        if (!profile) {
            return;
        }

        const getUserContent = async () => {
            const query = `
            query {
                content: getUserContent {
                    entityType
                    entity {
                        id
                        title
                        slug
                        membersCount
                        totalLessons
                        completedLessonsCount
                        featuredImage {
                            file
                            thumbnail
                        }
                        featuredImageAnchor
                        type
                        kind
                        brand
                        certificateId
                    }
                }
            }
            `;

            try {
                const fetch = new FetchBuilder()
                    .setUrl(`${address.backend}/api/graph`)
                    .setPayload(query)
                    .setIsGraphQLEndpoint(true)
                    .build();
                setLoading(true);
                const response = await fetch.exec();
                let elsewhere: ContentItem[] = [];
                try {
                    const marked = await new FetchBuilder()
                        .setUrl(`${address.backend}/api/graph`)
                        .setPayload(`query { o: getOwnedElsewhere }`)
                        .setIsGraphQLEndpoint(true)
                        .build()
                        .exec();
                    elsewhere = (marked?.o?.items ?? []).map((item: any) => ({
                        entityType: "course",
                        entity: {
                            ...item,
                            elsewhere: item.sources,
                            completedLessonsCount: 0,
                            totalLessons: 0,
                        },
                    }));
                } catch (e) {}
                if (response.content) {
                    // Things marked as owned on another platform are listed after the ones owned here.
                    const have = new Set(
                        response.content.map((item: any) => item.entity.id),
                    );
                    setData([
                        ...response.content,
                        ...elsewhere.filter((item) => !have.has(item.entity.id)),
                    ]);
                }
            } catch (e: any) {
            } finally {
                setLoading(false);
            }
        };

        getUserContent();
    }, [address.backend, profile, userId]);

    // The person's running memberships, shown as badges, with a way to manage the subscription.
    const [memberships, setMemberships] = useState<{ name: string; plan: string; type: string; canManage: boolean }[]>([]);
    useEffect(() => {
        if (!profile) return;
        new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload(`query { m: getMyMemberships }`)
            .setIsGraphQLEndpoint(true)
            .build()
            .exec()
            .then((r: any) => setMemberships(r?.m?.memberships ?? []))
            .catch(() => undefined);
    }, [address.backend, profile]);
    const manage = async () => {
        try {
            const r: any = await new FetchBuilder()
                .setUrl(`${address.backend}/api/graph`)
                .setPayload({
                    query: `mutation ($u: String!) { r: manageSubscription(returnUrl: $u) }`,
                    variables: { u: "/dashboard/my-content" },
                })
                .setIsGraphQLEndpoint(true)
                .build()
                .exec();
            if (r?.r?.url) window.location.href = r.r.url;
        } catch (e) {}
    };
    const [kindFilter, setKindFilter] = useState("");
    const [brandFilter, setBrandFilter] = useState("");
    // One list by default; the person can ask for it to be split under brand headings.
    const [groupByBrand, setGroupByBrand] = useState(false);
    const everything = data.filter(
        (item) => item.entityType.toLowerCase() === type.toLowerCase(),
    );
    const ofType = everything.filter((item) => isResource(item.entity) === (group === "media"));
    const hasCourses = everything.some((item) => !isResource(item.entity));
    useEffect(() => {
        if (group !== "auto" || loading) return;
        router.replace(`/dashboard/my-content/${hasCourses || !everything.length ? "courses" : "media"}`);
    }, [group, loading, hasCourses, everything.length, router]);
    // Kinds the person owns, in the usual order (courses only have kinds).
    const kindsOwned =
        type.toLowerCase() === "course"
            ? PRODUCT_KINDS.filter((kind) =>
                  ofType.some((item) => kindOf(item.entity) === kind.value),
              )
            : [];
    const brandsOwned = Array.from(
        new Set(ofType.map((item) => item.entity.brand).filter(Boolean)),
    ).sort() as string[];
    const items = ofType
        .filter((item) => !kindFilter || kindOf(item.entity) === kindFilter)
        .filter((item) => !brandFilter || item.entity.brand === brandFilter);

    if (loading || group === "auto") {
        return <SkeletonGrid />;
    }

    const filters = (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div
                className="flex flex-wrap gap-2"
                role="group"
                aria-label="Filter by kind"
            >
                {kindsOwned.length > 1 &&
                    [{ value: "", label: "All" }, ...kindsOwned].map((kind) => (
                        <button
                            key={kind.value || "all"}
                            type="button"
                            aria-pressed={kindFilter === kind.value}
                            className={`rounded-md border border-black px-2.5 py-1 text-sm ${kindFilter === kind.value ? "bg-black text-white" : "bg-white text-black hover:bg-neutral-200"}`}
                            onClick={() => setKindFilter(kind.value)}
                        >
                            {kind.label}
                        </button>
                    ))}
            </div>
            {brandsOwned.length > 0 && (
                <select
                    aria-label="Filter by brand"
                    className="h-7 rounded border border-black bg-white px-2 text-sm text-black"
                    value={brandFilter}
                    onChange={(event) => setBrandFilter(event.target.value)}
                >
                    <option value="">All brands</option>
                    {brandsOwned.map((brand) => (
                        <option key={brand} value={brand}>
                            {brand}
                        </option>
                    ))}
                </select>
            )}
            {brandsOwned.length > 1 && !brandFilter && (
                <button
                    type="button"
                    aria-pressed={groupByBrand}
                    className={`rounded-md border border-black px-2.5 py-1 text-sm ${groupByBrand ? "bg-black text-white" : "bg-white text-black hover:bg-neutral-200"}`}
                    onClick={() => setGroupByBrand(!groupByBrand)}
                >
                    Group by brand
                </button>
            )}
            <CardSizeControl />
        </div>
    );

    if (ofType.length === 0) {
        return (
            <AdminEmptyState
                title={group === "media" ? "No music, books or other media yet" : "No courses yet"}
                actionLabel={MY_CONTENT_BROWSE_PRODUCTS}
                actionHref="/products"
            />
        );
    }

    // Only when asked for: group under brand headings.
    const grouped = groupByBrand && !brandFilter && brandsOwned.length > 1;
    const groups: { brand: string; items: ContentItem[] }[] = grouped
        ? [
              ...brandsOwned.map((brand) => ({
                  brand,
                  items: items.filter((item) => item.entity.brand === brand),
              })),
              {
                  brand: "Other",
                  items: items.filter((item) => !item.entity.brand),
              },
          ].filter((group) => group.items.length)
        : [];

    const membershipStrip = memberships.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm" data-testid="my-memberships">
            <span className="font-medium">Your memberships:</span>
            {memberships.map((m, i) => (
                <span key={i} className="rounded-full border border-black bg-white px-3 py-0.5 text-black">
                    ✓ {m.name}
                </span>
            ))}
            {memberships.some((m) => m.canManage) && (
                <button type="button" className="rounded-md border border-black bg-white px-2.5 py-1 text-black hover:bg-neutral-200" onClick={() => void manage()}>
                    Manage subscription
                </button>
            )}
        </div>
    );

    return (
        <>
            {membershipStrip}
            {filters}
            {grouped ? (
                <div className="space-y-6">
                    {groups.map((group) => (
                        <section key={group.brand}>
                            <h2 className="mb-2 text-lg font-semibold">
                                {group.brand}
                            </h2>
                            <ContentGrid items={group.items} />
                        </section>
                    ))}
                </div>
            ) : (
                <ContentGrid items={items} />
            )}
        </>
    );
}

