import React, { useState } from "react";
import { Image, Link as AppLink } from "@courselit/components-library";
import { Link } from "../settings";
import { Media } from "@courselit/common-models";
import { ThemeStyle } from "@courselit/page-models";
import { Header4, Button, Drawer } from "@courselit/page-primitives";
import PageLink from "./link";
import { MenuIcon } from "lucide-react";

interface MobileNavSettings {
    title: string;
    logo: Partial<Media>;
    logoHeight?: number;
    links: Link[];
    linkFontWeight: "font-normal" | "font-bold" | "font-light";
    spacingBetweenLinks: number;
    theme: ThemeStyle;
    showLoginControl: boolean;
    isGuest: boolean;
}

const MobileNav = (props: MobileNavSettings) => {
    const [open, setOpen] = useState(false);
    const { theme, isGuest, showLoginControl } = props;

    return (
        <Drawer
            open={open}
            setOpen={setOpen}
            trigger={
                <Button
                    variant="ghost"
                    size="icon"
                    theme={theme}
                    className="lg:!hidden"
                >
                    <MenuIcon className="h-4 w-4" />
                    <span className="sr-only">Toggle Menu</span>
                </Button>
            }
            side="right"
            theme={theme}
        >
            <AppLink
                href="/"
                onClick={() => {
                    setOpen(false);
                }}
            >
                <div className="flex items-center mb-4">
                    {props.logo && (
                        <div className="mr-2">
                            <img
                                alt=""
                                src={props.logo.file}
                                style={{
                                    height: props.logoHeight || 32,
                                    width: "auto",
                                    maxWidth: (props.logoHeight || 32) * 6,
                                    objectFit: "contain",
                                }}
                            />
                        </div>
                    )}
                    <Header4 theme={theme}>{props.title}</Header4>
                </div>
            </AppLink>
            <ul
                className="flex flex-col"
                style={{
                    gap: `${props.spacingBetweenLinks}px`,
                }}
            >
                {/* A signed-in member's Dashboard comes first. */}
                {showLoginControl && !isGuest && (
                    <>
                        <PageLink
                            theme={theme}
                            href="/dashboard"
                            linkFontWeight={props.linkFontWeight}
                            onClick={() => {
                                setOpen(false);
                            }}
                            isButton={false}
                            label="Dashboard"
                        />
                        <hr />
                    </>
                )}
                {props.links &&
                    (props.links as Link[]).map((link: Link, index) => (
                        <li key={index} className="list-none">
                            <PageLink
                                href={link.href}
                                theme={theme}
                                linkFontWeight={props.linkFontWeight}
                                onClick={() => {
                                    setOpen(false);
                                }}
                                isButton={link.isButton}
                                label={link.label}
                                newTab={link.newTab}
                            />
                            {/* A drop-down's items, indented under it. */}
                            {!!link.children?.length && (
                                <ul
                                    className="mt-1 flex flex-col border-l pl-4 text-[0.95em]"
                                    style={{ gap: `${Math.max(4, Math.round(props.spacingBetweenLinks / 2))}px` }}
                                    data-testid="mobile-sub-links"
                                >
                                    {link.children.map((child, childIndex) => (
                                        <li key={childIndex} className="list-none">
                                            <PageLink
                                                href={child.href}
                                                theme={theme}
                                                linkFontWeight="font-normal"
                                                onClick={() => {
                                                    setOpen(false);
                                                }}
                                                isButton={false}
                                                label={child.label}
                                                newTab={child.newTab}
                                            />
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </li>
                    ))}
                {showLoginControl && (
                    <>
                        <hr />
                        <PageLink
                            theme={theme}
                            href={isGuest ? "/login" : "/logout"}
                            label={isGuest ? "Login" : "Logout"}
                            linkFontWeight={props.linkFontWeight}
                            onClick={() => {
                                setOpen(false);
                            }}
                            isButton={false}
                        />
                    </>
                )}
            </ul>
        </Drawer>
    );
};

export default MobileNav;
