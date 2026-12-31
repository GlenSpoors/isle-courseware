"use client";

import { soldOut } from "@/lib/product-variants";
import { useContext, useEffect, useState } from "react";
import { FetchBuilder, countryOf, formatMoney } from "@courselit/utils";
import {
    AddressContext,
    ServerConfigContext,
    TypefacesContext,
} from "@components/contexts";
import { ProfileContext } from "@components/contexts";
import BaseLayout from "@components/public/base-layout";
import AddToCart from "@components/public/cart/add-to-cart";
import { Profile } from "@courselit/common-models";

export default function ClientSidePage({
    page,
    siteinfo,
    theme,
    dress,
}: {
    page;
    siteinfo;
    theme;
    dress?: { style: Record<string, any>; css: string };
}) {
    const home = countryOf(siteinfo).name;
    const money = (amount: number) =>
        formatMoney(amount, siteinfo?.currencyISOCode || "aud");
    const typefaces = useContext(TypefacesContext);
    const config = useContext(ServerConfigContext);
    const { profile } = useContext(ProfileContext);
    const address = useContext(AddressContext);

    const sources: { label: string; url: string }[] =
        page?.pageData?.sources ?? [];
    const courseId: string | undefined = page?.pageData?.courseId;
    const [markedElsewhere, setMarkedElsewhere] = useState(false);

    // Whether this person has already marked it as owned elsewhere.
    useEffect(() => {
        if (!profile?.userId || !courseId || sources.length === 0) return;
        let cancelled = false;
        new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload(`query { o: getOwnedElsewhere }`)
            .setIsGraphQLEndpoint(true)
            .build()
            .exec()
            .then((response: any) => {
                if (!cancelled) {
                    setMarkedElsewhere(
                        (response?.o?.items ?? []).some(
                            (item: any) => item.id === courseId,
                        ),
                    );
                }
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [address.backend, profile?.userId, courseId, sources.length]);

    const toggleElsewhere = async (owned: boolean) => {
        try {
            await new FetchBuilder()
                .setUrl(`${address.backend}/api/graph`)
                .setPayload({
                    query: `mutation ($courseId: String!, $owned: Boolean!) { r: setOwnedElsewhere(courseId: $courseId, owned: $owned) }`,
                    variables: { courseId, owned },
                })
                .setIsGraphQLEndpoint(true)
                .build()
                .exec();
            setMarkedElsewhere(owned);
        } catch (e) {}
    };

    if (!page) {
        return null;
    }

    const layoutWithoutHeaderFooter = page?.layout
        ?.filter((layout: any) => !["header", "footer"].includes(layout.name))
        ?.map((layout: any) => ({
            ...layout,
            settings: layout.settings || {},
        }));

    const owned =
        !!page.pageData?.courseId &&
        !!(profile as any)?.purchases?.some(
            (purchase: any) => purchase.courseId === page.pageData.courseId,
        );

    // Postage, other shops and "Add to cart": under the title and picture. Nothing if there is none of them.
    const shop =
        courseId || sources.length > 0 ? (
            <>
                {page.pageData?.physical && (
                    <div
                        className="border-b bg-neutral-100 px-4 py-2 text-center text-sm text-black"
                        data-testid="physical-info"
                    >
                        <strong>
                            {soldOut(page.pageData.physical)
                                ? "Sold out"
                                : "Printed and posted"}
                        </strong>
                        {!page.pageData.physical.variants?.length &&
                        page.pageData.physical.stock !== null &&
                        page.pageData.physical.stock > 0 &&
                        page.pageData.physical.stock <= 5
                            ? ` · only ${page.pageData.physical.stock} left`
                            : ""}
                        {` · postage ${money(page.pageData.physical.shipAu)} within ${home}`}
                        {page.pageData.physical.shipWorld !== null
                            ? `, ${money(page.pageData.physical.shipWorld)} overseas`
                            : ` (${home} only)`}
                        {page.pageData.physical.makingTime
                            ? ` · ${page.pageData.physical.makingTime}`
                            : ""}
                    </div>
                )}
                {sources.length > 0 && (
                    <div
                        className="border-b bg-neutral-100 px-4 py-2 text-center text-sm text-black"
                        data-testid="available-from"
                    >
                        <strong>
                            {page.pageData?.externalOnly
                                ? "Available from:"
                                : "Also available from:"}
                        </strong>{" "}
                        {sources.map((source, index) => (
                            <span key={source.url}>
                                {index > 0 && " · "}
                                <a
                                    className="underline"
                                    href={source.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    {source.label}
                                </a>
                            </span>
                        ))}
                        {profile?.userId && !owned && (
                            <button
                                type="button"
                                className="ml-3 rounded-md border border-black bg-white px-2 py-0.5 text-black hover:bg-neutral-200"
                                onClick={() =>
                                    toggleElsewhere(!markedElsewhere)
                                }
                            >
                                {markedElsewhere
                                    ? "✓ Marked as owned elsewhere (undo)"
                                    : "I own this (bought elsewhere)"}
                            </button>
                        )}
                    </div>
                )}
                {courseId && !page.pageData?.externalOnly && (
                    <AddToCart courseId={courseId} />
                )}
            </>
        ) : undefined;

    return (
        <>
            {owned && (
                <div className="border-b bg-neutral-100 px-4 py-2 text-center text-sm text-black">
                    {page.pageData?.physical ? (
                        <>
                            You have bought this before.{" "}
                            <a
                                className="underline"
                                href={`/checkout?type=course&id=${page.pageData.courseId}`}
                            >
                                Buy again
                            </a>
                        </>
                    ) : (
                        <>
                            You own this.{" "}
                            <a
                                className="underline"
                                href="/dashboard/my-content"
                            >
                                Open it in My content
                            </a>
                        </>
                    )}
                </div>
            )}
            {dress && <style>{dress.css}</style>}
            <BaseLayout
                afterBanner={shop}
                bodyStyle={dress?.style}
                layout={layoutWithoutHeaderFooter}
                title={page.title || page.pageData?.title}
                pageData={page.pageData}
                siteInfo={siteinfo}
                theme={theme}
                state={{
                    config: config,
                    siteinfo,
                    address,
                    profile: profile as Profile,
                    auth: profile?.email
                        ? {
                              guest: false,
                              checked: true,
                          }
                        : {
                              guest: true,
                              checked: true,
                          },
                    networkAction: false,
                    theme,
                    typefaces,
                    message: {
                        message: "",
                        open: false,
                        action: null,
                    },
                }}
            />
        </>
    );
}
