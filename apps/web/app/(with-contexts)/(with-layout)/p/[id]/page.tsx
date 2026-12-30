import { getFullSiteSetup, getPage } from "@ui-lib/utils";
import { getAddressFromHeaders } from "@/app/actions";
import { BRAND } from "@courselit/utils";
import ClientSidePage from "./client-side-page";
import { headers } from "next/headers";
import type { Metadata, ResolvingMetadata } from "next";
import { Media } from "@courselit/common-models";
import { notFound } from "next/navigation";
import { FetchBuilder } from "@courselit/utils";
import { BrandBar } from "@components/public/brand-bar";
import { hasLook, lookCss, lookFor, lookStyle } from "@/lib/product-look";
import { generateThemeStyles } from "@/lib/theme-styles";

type Props = {
    params: Promise<{
        id: string;
    }>;
};

export async function generateMetadata(
    props: Props,
    parent: ResolvingMetadata,
): Promise<Metadata> {
    const params = await props.params;
    const address = await getAddressFromHeaders(headers);
    const [siteInfo, page] = await Promise.all([
        getFullSiteSetup(address),
        getPage(address, params.id),
    ]);
    if (!siteInfo) {
        return {
            title: `${(await parent)?.title?.absolute}`,
        };
    }

    if (!page) {
        return {
            title: "Page not found",
        };
    }

    const title = page?.title || page.pageData?.title || page.name;
    const socialImage: Media | undefined =
        page.socialImage ||
        (page.pageData?.featuredImage as Media) ||
        siteInfo.settings.logo;
    const description = page.description;

    return {
        generator: BRAND.name,
        title: `${title} | ${(await parent)?.title?.absolute}`,
        description,
        openGraph: {
            title: `${title} | ${(await parent)?.title?.absolute}`,
            description,
            images: [
                {
                    url: socialImage?.file || "",
                    alt: socialImage?.caption || "",
                },
            ],
        },
        twitter: {
            title: `${title} | ${(await parent)?.title?.absolute}`,
            description,
            images: [
                {
                    url: socialImage?.file || "",
                    alt: socialImage?.caption || "",
                },
            ],
        },
        robots: {
            index: page.robotsAllowed,
        },
        icons: {
            icon: siteInfo.settings.logo?.file || "/favicon.ico",
        },
    };
}

export default async function Page(props: Props) {
    const params = await props.params;
    const address = await getAddressFromHeaders(headers);
    const [siteInfo, page] = await Promise.all([
        getFullSiteSetup(address),
        getPage(address, params.id),
    ]);
    if (!siteInfo) {
        return null;
    }

    if (!page) {
        return notFound();
    }

    // A product page is shown in its own theme, else its brand's, else the site's, with a bar
    // back to the brand's website. A failure here must not stop the page.
    let theme = siteInfo.theme;
    let branded: any = null;
    const courseId = page.pageData?.courseId;
    if (page.pageData?.pageType === "product" && courseId) {
        try {
            const requestHeaders = await headers();
            const response = await new FetchBuilder()
                .setUrl(`${address}/api/graph`)
                .setPayload({
                    query: `query ($id: String!) { t: getProductTheme(courseId: $id) { themeId name theme { colors typography interactives structure } } }`,
                    variables: { id: courseId },
                })
                .setHeaders({ cookie: requestHeaders.get("cookie") ?? "" })
                .setIsGraphQLEndpoint(true)
                .build()
                .exec();
            if (response?.t) {
                branded = {
                    id: response.t.themeId,
                    name: response.t.name,
                    theme: response.t.theme,
                };
                theme = branded;
            }
        } catch (error) {
            branded = null;
        }
    }

    // The product's own background and headings, if it has them. Again, a failure must not stop the page.
    let dress: { style: Record<string, any>; css: string } | undefined;
    if (page.pageData?.pageType === "product" && courseId) {
        try {
            const requestHeaders = await headers();
            const response = await new FetchBuilder()
                .setUrl(`${address}/api/graph`)
                .setPayload({
                    query: `query ($id: String!) { p: getCourse(id: $id) { kind details featuredImage { file } } }`,
                    variables: { id: courseId },
                })
                .setHeaders({ cookie: requestHeaders.get("cookie") ?? "" })
                .setIsGraphQLEndpoint(true)
                .build()
                .exec();
            if (response?.p) {
                const shown = lookFor({
                    kind: response.p.kind,
                    details: response.p.details,
                    cover: response.p.details?.pageCover?.file || response.p.featuredImage?.file,
                    themeBackground: (theme as any)?.theme?.colors?.light?.background,
                    themeHeadingFont: (theme as any)?.theme?.typography?.header1?.fontFamily,
                });
                if (hasLook(shown)) dress = { style: lookStyle(shown), css: lookCss(shown) };
            }
        } catch (error) {
            dress = undefined;
        }
    }

    return (
        <>
            {/* The site's own theme is written after the page's: the extra class in this selector lets the product's win. */}
            {branded && <style>{generateThemeStyles(branded, ".courselit-theme .courselit-theme")}</style>}
            {branded && <BrandBar theme={branded} />}
            <ClientSidePage
                page={page}
                siteinfo={siteInfo.settings}
                theme={theme}
                dress={dress}
            />
        </>
    );
}
