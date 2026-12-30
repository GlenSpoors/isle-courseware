"use client";

import { AddressContext, ThemeContext } from "@components/contexts";
import { Section } from "@courselit/page-primitives";
import { FetchBuilder } from "@courselit/utils";
import { useSearchParams } from "next/navigation";
import { useContext, useEffect, useState } from "react";
import { BrandBar } from "@components/public/brand-bar";
import { generateThemeStyles } from "@/lib/theme-styles";
import ProductCheckout from "./product";

export default function CheckoutPage() {
    const { theme: siteTheme } = useContext(ThemeContext);
    const address = useContext(AddressContext);
    const searchParams = useSearchParams();
    const id = searchParams?.get("id");
    const type = searchParams?.get("type");
    // What is being bought is shown in its own theme, else its brand's, else the site's, with a
    // bar back to the brand's website. A failure here must not stop the checkout.
    const [branded, setBranded] = useState<any>(null);

    useEffect(() => {
        if (!id || type !== "course") return;
        let cancelled = false;
        new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload({
                query: `query ($id: String!) { t: getProductTheme(courseId: $id) { themeId name theme { colors typography interactives structure } } }`,
                variables: { id },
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
    }, [address.backend, id, type]);

    const theme = branded ?? siteTheme;

    return (
        <div className="courselit-theme isle-checkout-scope bg-background text-foreground">
            {branded && (
                <style>
                    {generateThemeStyles(
                        branded,
                        ".courselit-theme.isle-checkout-scope",
                    )}
                </style>
            )}
            {branded && <BrandBar theme={branded} />}
            <Section theme={theme.theme}>
                <div className="flex flex-col">
                    <ProductCheckout />
                </div>
            </Section>
        </div>
    );
}
