import React from "react";
import { Link } from "@courselit/components-library";
import SiteLogo from "./site-logo";
import { SiteInfo } from "@courselit/common-models";

interface BrandingProps {
    siteinfo: SiteInfo;
}

export default function Branding({ siteinfo }: BrandingProps) {
    return (
        <Link href="/">
            <div className="flex items-center">
                {siteinfo.logo?.file && (
                    <div className="mr-2">
                        <SiteLogo siteinfo={siteinfo} />
                    </div>
                )}
                <p className="text-2xl font-bold">{siteinfo.title}</p>
            </div>
        </Link>
    );
}
