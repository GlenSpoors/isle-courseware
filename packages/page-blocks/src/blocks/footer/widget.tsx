import React from "react";
import { Link } from "@courselit/components-library";
import Settings from "./settings";
import { State } from "@courselit/common-models";
import {
    titleFontSize as defaultTitleFontSize,
    socials as defaultSocials,
    socialIconsSize as defaultSocialIconsSize,
} from "./defaults";
import {
    Facebook,
    Twitter,
    LinkedIn,
    Instagram,
    Github,
    Discord,
    Youtube,
} from "@courselit/icons";
import {
    Header1,
    Header4,
    Link as PageLink,
    Section,
} from "@courselit/page-primitives";
import clsx from "clsx";
import { BRAND, footerLookStyle } from "@courselit/utils";
import { ThemeStyle } from "@courselit/page-models";

// Read out for the social icons, which have no words.
const SOCIAL_NAMES: Record<string, string> = {
    facebook: "Facebook",
    twitter: "X (Twitter)",
    instagram: "Instagram",
    linkedin: "LinkedIn",
    youtube: "YouTube",
    github: "GitHub",
    discord: "Discord",
};

export interface WidgetProps {
    settings: Settings;
    state: State;
}

const Widget = ({
    settings: {
        verticalPadding,
        sections,
        titleFontSize = defaultTitleFontSize,
        socials = defaultSocials,
        socialIconsSize = defaultSocialIconsSize,
        maxWidth,
        look,
    },
    state,
}: WidgetProps) => {
    const { theme } = state;
    const overiddenTheme: ThemeStyle = JSON.parse(JSON.stringify(theme.theme));
    overiddenTheme.structure.page.width =
        maxWidth || theme.theme.structure.page.width;
    overiddenTheme.structure.section.padding.y =
        verticalPadding || theme.theme.structure.section.padding.y;

    return (
        <Section theme={overiddenTheme} component="footer" className="border-t" style={footerLookStyle(look)}>
            <div
                className={`flex flex-col lg:justify-between lg:!flex-row w-full gap-4`}
            >
                <div className="flex flex-col gap-4">
                    <Header1
                        className={`text-${titleFontSize}xl mb-4 font-bold`}
                        theme={overiddenTheme}
                    >
                        {state.siteinfo.title}
                    </Header1>
                    <div className="flex flex-wrap gap-4 items-center mb-8">
                        {Object.keys(socials).map((key) => (
                            <React.Fragment key={key}>
                                {socials[key] && (
                                    <Link key={key} href={socials[key]}>
                                        <span className="sr-only">
                                            {SOCIAL_NAMES[key] || key}
                                        </span>
                                        {key === "facebook" && (
                                            <Facebook
                                                width={socialIconsSize}
                                                height={socialIconsSize}
                                            />
                                        )}
                                        {key === "twitter" && (
                                            <Twitter
                                                width={socialIconsSize}
                                                height={socialIconsSize}
                                            />
                                        )}
                                        {key === "instagram" && (
                                            <Instagram
                                                width={socialIconsSize}
                                                height={socialIconsSize}
                                            />
                                        )}
                                        {key === "linkedin" && (
                                            <LinkedIn
                                                width={socialIconsSize}
                                                height={socialIconsSize}
                                            />
                                        )}
                                        {key === "youtube" && (
                                            <Youtube
                                                width={socialIconsSize}
                                                height={socialIconsSize}
                                            />
                                        )}
                                        {key === "github" && (
                                            <Github
                                                width={socialIconsSize}
                                                height={socialIconsSize}
                                            />
                                        )}
                                        {key === "discord" && (
                                            <Discord
                                                width={socialIconsSize}
                                                height={socialIconsSize}
                                            />
                                        )}
                                    </Link>
                                )}
                            </React.Fragment>
                        ))}
                    </div>
                    {!state.siteinfo.hideCourseLitBranding && (
                        <span className="flex flex-col items-start gap-1">
                            <Link
                                href={BRAND.url}
                                openInSameTab={false}
                                className="px-2 py-1 border rounded-md bg-[#FFFFFF] text-[#000000] text-sm text-center"
                            >
                                Powered by{" "}
                                <span className="font-semibold">{BRAND.poweredBy}</span>
                            </Link>
                            <span className="text-xs opacity-80" data-testid="built-on">
                                a branch of{" "}
                                <a href={BRAND.builtOnUrl} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">
                                    {BRAND.builtOn}
                                </a>
                            </span>
                        </span>
                    )}
                    {/* Always shown: the licence says everyone who uses the site is offered its source. */}
                    <Link href={BRAND.sourceUrl} openInSameTab={false}>
                        <PageLink theme={overiddenTheme} className="text-xs">
                            <span data-testid="source-link">Source code</span>
                        </PageLink>
                    </Link>
                </div>
                <div className="flex flex-col flex-wrap lg:!flex-row gap-8">
                    {sections &&
                        sections.length > 0 &&
                        sections.map((section) => (
                            <div
                                key={section.name}
                                className="flex flex-col lg:max-w-[160px]"
                            >
                                <Header4
                                    className={clsx("mb-4", "text-sm")}
                                    theme={overiddenTheme}
                                >
                                    {section.name}
                                </Header4>
                                <div className="flex flex-col gap-2">
                                    {section.links.map((link, index) =>
                                        link.href ? (
                                            <Link key={index} href={link.href}>
                                                <PageLink
                                                    theme={overiddenTheme}
                                                    className="text-xs"
                                                >
                                                    {link.label}
                                                </PageLink>
                                            </Link>
                                        ) : (
                                            <p key={index} className="text-xs">
                                                {link.label}
                                            </p>
                                        ),
                                    )}
                                </div>
                            </div>
                        ))}
                </div>
            </div>
        </Section>
    );
};

export default Widget;
