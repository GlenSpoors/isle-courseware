import { getFullSiteSetup } from "@ui-lib/utils";
import { getAddressFromHeaders } from "@/app/actions";
import { BRAND } from "@courselit/utils";
import ClientSidePage from "./p/[id]/client-side-page";
import { headers } from "next/headers";
import type { Metadata, ResolvingMetadata } from "next";
import FirstRunPopup from "./first-run-popup";
import { redirect } from "next/navigation";
import { getProfile } from "../action";

type Props = {
    params: {
        id: string;
    };
};

export async function generateMetadata(
    { params }: Props,
    parent: ResolvingMetadata,
): Promise<Metadata> {
    const address = await getAddressFromHeaders(headers);
    const siteInfo = await getFullSiteSetup(address, "homepage");
    if (!siteInfo) {
        return {
            title: BRAND.name,
        };
    }

    const page = siteInfo.page;

    const title = page.title || siteInfo.settings.title;
    const socialImage = page.socialImage || siteInfo.settings.logo;
    const description = page.description || siteInfo.settings.subtitle;

    return {
        generator: BRAND.name,
        title,
        description,
        openGraph: {
            title,
            description,
            images: [
                {
                    url: socialImage?.file || "",
                    alt: socialImage?.caption || "",
                },
            ],
        },
        twitter: {
            title,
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

export default async function Page({
    searchParams,
}: {
    searchParams: Promise<{ firstrun?: string; splash?: string }>;
}) {
    // "/" is the front page for people who are not signed in (the About page: edit it under Pages). Signed-in members
    // go straight to My Media. /?splash=1 shows the front page to anyone.
    const query = await searchParams;
    if (query.firstrun !== "1" && query.splash !== "1") {
        const profile = await getProfile();
        if (profile?.userId) {
            redirect("/dashboard/my-content/media");
        }
    }

    const address = await getAddressFromHeaders(headers);
    const siteInfo = await getFullSiteSetup(address, "homepage");
    if (!siteInfo) {
        return null;
    }
    const firstRun = (await searchParams).firstrun === "1";

    return (
        <>
            <ClientSidePage
                page={siteInfo.page}
                siteinfo={siteInfo.settings}
                theme={siteInfo.theme}
            />
            {firstRun && <FirstRunPopup />}
        </>
    );
}
