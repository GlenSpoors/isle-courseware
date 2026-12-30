"use client";

import { useCallback, useContext, useEffect, useState } from "react";
import { withHalfPadding } from "@/lib/half-padding";
import { ProductsList } from "./products-list";
import { useRouter, useSearchParams } from "next/navigation";
import { Header1, Section } from "@courselit/page-primitives";
import { AddressContext, ThemeContext } from "@components/contexts";
import { FetchBuilder } from "@courselit/utils";
import { BrandBar } from "@components/public/brand-bar";
import { generateThemeStyles } from "@/lib/theme-styles";
import { PRODUCT_KINDS, capitalWord, kindPlural } from "@/lib/product-kinds";

export default function CoursesPage() {
    const searchParams = useSearchParams();
    const page = parseInt(searchParams?.get("page") || "1");
    const brand = searchParams?.get("brand") || "";
    // ?kind=course (the header's Courses link) lists only that kind.
    const asked = searchParams?.get("kind") || "";
    const kind = PRODUCT_KINDS.some((item) => item.value === asked) ? asked : "";
    const router = useRouter();
    const { theme: siteTheme } = useContext(ThemeContext);
    const address = useContext(AddressContext);
    // With ?brand=<Brand> the list shows only that brand, in the brand's theme and with a bar
    // back to its website. A failure here must not stop the page.
    const [branded, setBranded] = useState<any>(null);

    useEffect(() => {
        setBranded(null);
        if (!brand) return;
        let cancelled = false;
        new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload({
                query: `query ($brand: String!) { t: getBrandTheme(brand: $brand) { themeId name theme { colors typography interactives structure } } }`,
                variables: { brand },
            })
            .setIsGraphQLEndpoint(true)
            .build()
            .exec()
            .then((response: any) => {
                if (!cancelled && response?.t?.theme?.colors) {
                    setBranded({
                        id: response.t.themeId,
                        name: response.t.name,
                        theme: response.t.theme,
                    });
                }
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [address.backend, brand]);

    const handlePageChange = useCallback(
        (value: number) => {
            router.push(
                `/products?page=${value}${brand ? `&brand=${encodeURIComponent(brand)}` : ""}${kind ? `&kind=${kind}` : ""}`,
            );
        },
        [router, brand, kind],
    );

    const theme = branded ?? siteTheme;

    return (
        <div className="courselit-theme isle-products-scope bg-background text-foreground">
            {branded && (
                <style>
                    {generateThemeStyles(
                        branded,
                        ".courselit-theme.isle-products-scope",
                    )}
                </style>
            )}
            {branded && <BrandBar theme={branded} />}
            <Section theme={withHalfPadding(theme.theme)}>
                <div className="flex flex-col gap-4 min-h-[80vh]">
                    <Header1 theme={theme.theme}>
                        {brand
                            ? `${brand} ${kind ? kindPlural(kind) : "products"}`
                            : kind
                              ? capitalWord(kindPlural(kind))
                              : "Products"}
                    </Header1>
                    <ProductsList
                        theme={theme.theme}
                        page={page}
                        brand={brand}
                        kind={kind}
                        onShowAll={() => router.push(brand ? `/products?brand=${encodeURIComponent(brand)}` : "/products")}
                        onPageChange={handlePageChange}
                    />
                </div>
            </Section>
        </div>
    );
}
