import React from "react";
import type { SiteInfo } from "@courselit/common-models";

export const DEFAULT_LOGO_HEIGHT = 36;
export const MIN_LOGO_HEIGHT = 16;
export const MAX_LOGO_HEIGHT = 160;

/**
 * The site logo at the height set in Settings, with its own proportions (a wide logo is
 * not squashed into a square).
 */
export default function SiteLogo({
    siteinfo,
    className,
}: {
    siteinfo: Pick<SiteInfo, "logo" | "logoHeight">;
    className?: string;
}) {
    if (!siteinfo.logo?.file) {
        return null;
    }
    const height = Math.min(
        MAX_LOGO_HEIGHT,
        Math.max(MIN_LOGO_HEIGHT, siteinfo.logoHeight || DEFAULT_LOGO_HEIGHT),
    );

    return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
            src={siteinfo.logo.file}
            alt="logo"
            data-testid="site-logo"
            className={className}
            style={{
                height,
                width: "auto",
                maxWidth: height * 6,
                objectFit: "contain",
            }}
        />
    );
}
