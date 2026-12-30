import React, { useEffect, useState } from "react";
import Settings, { Link } from "../settings";
import {
    Image,
    Link as AppLink,
    Menu,
    MenuItem2,
    Button2,
} from "@courselit/components-library";
import { Github, Person } from "@courselit/icons";
import { WidgetProps } from "@courselit/common-models";
import MobileNav from "./mobile-nav";
import {
    linkAlignment as defaultLinkAlignment,
    spacingBetweenLinks as defaultSpacingBetweenLinks,
    linkFontWeight as defaultLinkFontWeight,
} from "../defaults";
import {
    Header4,
    Section,
    Link as PrimitiveLink,
    Button,
} from "@courselit/page-primitives";
import PageLink from "./link";
import { DEFAULT_HEADER_ICONS } from "../settings";
import clsx from "clsx";
import { ThemeStyle } from "@courselit/page-models";
import { Moon, ShoppingCart, Sun } from "lucide-react";
import { useGithubStars } from "./use-github-stars";
import { usePathname } from "next/navigation";

export default function Widget({
    state,
    settings,
    toggleTheme,
    nextTheme,
    headerTool,
}: WidgetProps<Settings> & {
    // Supplied by the app: draws one of the signed-in member's icons (media, courses, feed, calendar, notifications) by id.
    headerTool?: (id: string) => React.ReactNode;
}) {
    const { theme } = state;
    const overiddenTheme: ThemeStyle = JSON.parse(JSON.stringify(theme.theme));
    overiddenTheme.structure.page.width =
        settings.maxWidth || theme.theme.structure.page.width;
    // The vertical padding is set on the inner box below.
    overiddenTheme.structure.section.padding.y = "py-0";
    const [isClient, setIsClient] = useState(false);
    const [userMenuKey, setUserMenuKey] = useState(0);
    const pathname = usePathname();

    useEffect(() => {
        setIsClient(true);
    }, []);

    // Links the site adds to the signed-in person's menu (the Connections page). Only the ones they are to see come back.
    const [ownLinks, setOwnLinks] = useState<{ label: string; url: string }[]>([]);
    const signedIn = !!settings.showLoginControl && !state.auth.guest;
    useEffect(() => {
        if (!signedIn) return;
        fetch("/api/me/links")
            .then((r) => (r.ok ? r.json() : { links: [] }))
            .then((d) => setOwnLinks(d.links || []))
            .catch(() => {});
    }, [signedIn]);

    // How many things are in the cart (kept in this browser by the shop pages: apps/web/lib/cart-client.ts).
    const [inCart, setInCart] = useState(0);
    useEffect(() => {
        const count = () => {
            try {
                const entries = JSON.parse(localStorage.getItem("isle_cart") || "[]");
                setInCart(entries.reduce((n: number, e: any) => n + (Number(e.quantity) || 0), 0));
            } catch {
                setInCart(0);
            }
        };
        count();
        window.addEventListener("isle-cart", count);
        window.addEventListener("storage", count);
        return () => {
            window.removeEventListener("isle-cart", count);
            window.removeEventListener("storage", count);
        };
    }, []);

    useEffect(() => {
        setUserMenuKey((current) => current + 1);
    }, [pathname]);

    const linkClasses = "flex w-full";
    const linkAlignment = settings.linkAlignment || defaultLinkAlignment;
    const spacingBetweenLinks =
        settings.spacingBetweenLinks || defaultSpacingBetweenLinks;
    const linkFontWeight = settings.linkFontWeight || defaultLinkFontWeight;

    let stargazers = 0;
    if (settings.githubRepo && settings.showGithubStars) {
        // eslint-disable-next-line react-hooks/rules-of-hooks
        const { stargazersCount, isLoading, error } = useGithubStars(
            settings.githubRepo,
        );
        stargazers = stargazersCount;
    }
    const cardBorderWidth =
        overiddenTheme?.interactives?.card?.border?.width?.split("-")[1];
    const isLayoutFixed = settings.layout === "fixed" || !settings.layout;
    const closeUserMenu = () => setUserMenuKey((current) => current + 1);

    // The bar's icons at the right, in the order set in the header's settings (default: all, in the order of HEADER_ICONS).
    const iconIds = settings.headerIcons ?? DEFAULT_HEADER_ICONS;
    const cartIcon =
        inCart > 0 ||
        pathname?.startsWith("/products") ||
        pathname?.startsWith("/p/") ? (

                    <AppLink href="/cart" className="!no-underline">
                        <span
                            title="Cart"
                            aria-label={`Cart, ${inCart} ${inCart === 1 ? "item" : "items"}`}
                            data-testid="header-cart"
                            className="relative flex h-8 w-8 items-center justify-center rounded-full hover:bg-foreground/10"
                        >
                            <ShoppingCart className="h-4 w-4" />
                            {inCart > 0 && (
                                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-white px-1 text-[10px] font-semibold leading-none text-black">
                                    {inCart}
                                </span>
                            )}
                        </span>
                    </AppLink>
                        ) : null;
    const themeIcon = (
<Button
                    variant="ghost"
                    className="relative h-8 w-8 rounded-full"
                    size="icon"
                    theme={overiddenTheme}
                    onClick={() => toggleTheme()}
                    aria-label="Switch between light and dark"
                >
                    {isClient &&
                        (nextTheme === "dark" ? (
                            <Sun className="w-4 h-4" />
                        ) : (
                            <Moon className="w-4 h-4" />
                        ))}
                </Button>
    );
    const iconGroup = (
        <div className="flex items-center gap-1 sm:gap-2" data-testid="header-icons">
            {iconIds.map((id) => (
                <React.Fragment key={id}>
                    {id === "cart" ? cartIcon : id === "theme" ? themeIcon : headerTool?.(id)}
                </React.Fragment>
            ))}
        </div>
    );

    const mainContent = (
        <div
            className={`lc-hdr flex justify-between items-center w-full`}
            style={{
                paddingTop: 10,
                paddingBottom: 10,
                maxWidth: settings.maxWidthPx || 940,
                marginLeft: "auto",
                marginRight: "auto",
            }}
        >
            {/* Sizes: links 0.95rem, round 34px icon buttons, 44px logo. */}
            <style>{`div:has(>.lc-hdr){overflow:visible!important}.lc-hdr a,.lc-hdr a *{font-size:.95rem;white-space:nowrap}.lc-hdr [data-testid=site-title]{font-size:1.3rem}.lc-hdr button.rounded-full{height:34px;width:34px}.lc-hdr .lc-nav a{display:block;padding:8px 12px;border-radius:4px;text-decoration:none!important;color:inherit}.lc-hdr .lc-nav a *{text-decoration:none!important;color:inherit!important;font-weight:inherit}.lc-hdr .lc-nav a:hover{background:color-mix(in srgb,currentColor 14%,transparent)}.lc-hdr .lc-sub-wrap>a::after{content:"";display:inline-block;margin-left:6px;vertical-align:middle;border:4.5px solid transparent;border-top:5px solid currentColor;border-bottom:0}.lc-hdr .lc-sub-wrap{position:relative}.lc-hdr .lc-sub{display:none;position:absolute;left:0;top:100%;min-width:200px;flex-direction:column;padding:6px;border-radius:0 0 6px 6px;box-shadow:0 8px 20px rgba(0,0,0,.25);background:hsl(var(--background));color:hsl(var(--foreground));z-index:30}.lc-hdr .lc-sub-wrap:hover>.lc-sub,.lc-hdr .lc-sub-wrap:focus-within>.lc-sub{display:flex}.lc-hdr .lim-header-tools a:hover{background:color-mix(in srgb,currentColor 14%,transparent)}`}</style>
            <AppLink href={settings.logoHref || "/"} className="!no-underline">
                <div className="flex items-center">
                    {state.siteinfo.logo && (
                        <div className={settings.showTitle ? "mr-2" : ""}>
                            {/* Shown at the height set in Settings, keeping its proportions. */}
                            <img
                                alt={state.siteinfo.logo.caption}
                                src={state.siteinfo.logo.file}
                                data-testid="site-logo"
                                style={{
                                    height: state.siteinfo.logoHeight || 44,
                                    width: "auto",
                                    maxWidth:
                                            (state.siteinfo.logoHeight || 44) * 6,
                                    objectFit: "contain",
                                }}
                            />
                        </div>
                    )}
                    {/* The header shows the round logo only; the title text is shown
                        when there is no logo, or when the header setting showTitle is on. */}
                    {(settings.showTitle || !state.siteinfo.logo) && (
                        <Header4
                            theme={overiddenTheme}
                            data-testid="site-title"
                            style={{ fontWeight: 600, whiteSpace: "nowrap" }}
                        >
                            {state.siteinfo.title}
                        </Header4>
                    )}
                </div>
            </AppLink>
            <div
                className={`lc-nav hidden px-4 lg:!flex lg:!grow lg:!items-center ${
                    linkAlignment === "right"
                        ? "justify-end"
                        : linkAlignment === "center"
                          ? "justify-center"
                          : "justify-start"
                }`}
                style={{ gap: 4 }}
            >
                {settings.links &&
                    (settings.links as Link[])
                        .filter((x) => !x.isPrimary)
                        .map((link: Link, index) =>
                            link.children?.length ? (
                                // Opens on hover or keyboard focus.
                                <div key={index} className="lc-sub-wrap">
                                    <AppLink href={link.href || "#"} openInSameTab={!link.newTab}>
                                        <PrimitiveLink
                                            theme={overiddenTheme}
                                            className="no-underline"
                                        >
                                            {link.label}
                                        </PrimitiveLink>
                                    </AppLink>
                                    <div className="lc-sub">
                                        {link.children.map(
                                            (child, childIndex) => (
                                                <AppLink
                                                    key={childIndex}
                                                    href={child.href}
                                                    openInSameTab={!child.newTab}
                                                >
                                                    <PrimitiveLink
                                                        theme={overiddenTheme}
                                                        className="no-underline"
                                                    >
                                                        {child.label}
                                                    </PrimitiveLink>
                                                </AppLink>
                                            ),
                                        )}
                                    </div>
                                </div>
                            ) : (
                                <PageLink
                                    key={index}
                                    href={link.href}
                                    theme={overiddenTheme}
                                    linkFontWeight={linkFontWeight}
                                    isButton={link.isButton}
                                    label={link.label}
                                    newTab={link.newTab}
                                />
                            ),
                        )}
            </div>
            <div className="flex gap-4 items-center">
                {settings.githubRepo && (
                    <div className="lg:!block hidden">
                        <AppLink
                            href={`https://github.com/${settings.githubRepo}`}
                            openInSameTab={false}
                        >
                            <PrimitiveLink
                                theme={overiddenTheme}
                                className="flex items-center gap-2"
                            >
                                <Github width={24} height={24} />
                                {settings.showGithubStars && stargazers > 0 && (
                                    <span className="text-xs">
                                        {formatCompactNumber(stargazers)}
                                    </span>
                                )}
                            </PrimitiveLink>
                        </AppLink>
                    </div>
                )}
                {settings.links && (
                    <div className="lg:!block hidden">
                        {settings.links
                            .filter((x) => x.isPrimary)
                            .map((link: Link, index) => (
                                <PageLink
                                    key={index}
                                    href={link.href}
                                    theme={overiddenTheme}
                                    linkFontWeight={linkFontWeight}
                                    isButton={link.isButton}
                                    label={link.label}
                                    newTab={link.newTab}
                                />
                            ))}
                    </div>
                )}
                {settings.showLoginControl && !state.auth.guest && settings.myContentLink && (
                    <div className="lg:!block hidden">
                        <PageLink
                            href="/dashboard/my-content"
                            theme={overiddenTheme}
                            linkFontWeight={linkFontWeight}
                            isButton={false}
                            label="My content"
                        />
                    </div>
                )}
                {iconGroup}
                {settings.showLoginControl && (
                    <div className="lg:!block hidden">
                        <Menu
                            key={userMenuKey}
                            trigger={
                                <Button2
                                    variant="ghost"
                                    className="relative h-8 w-8 rounded-full"
                                    aria-label="Account menu"
                                >
                                    <div>
                                        <Person />
                                    </div>
                                </Button2>
                            }
                        >
                            {!state.auth.guest && (
                                <div className="px-2 py-1.5 text-sm">
                                    <div className="font-medium">
                                        {state.profile?.name ||
                                            state.profile?.email}
                                    </div>
                                    {state.profile?.name && (
                                        <div className="text-xs opacity-70">
                                            {state.profile?.email}
                                        </div>
                                    )}
                                </div>
                            )}
                            {!state.auth.guest && (
                                <MenuItem2 onSelect={closeUserMenu}>
                                    <AppLink
                                        href={"/dashboard/my-content/media"}
                                        className={linkClasses}
                                        onClick={closeUserMenu}
                                    >
                                        <PrimitiveLink
                                            theme={overiddenTheme}
                                            className="!no-underline"
                                        >
                                            My media
                                        </PrimitiveLink>
                                    </AppLink>
                                </MenuItem2>
                            )}
                            {!state.auth.guest && (
                                <MenuItem2 onSelect={closeUserMenu}>
                                    <AppLink
                                        href={"/dashboard/my-content/courses"}
                                        className={linkClasses}
                                        onClick={closeUserMenu}
                                    >
                                        <PrimitiveLink
                                            theme={overiddenTheme}
                                            className="!no-underline"
                                        >
                                            My courses
                                        </PrimitiveLink>
                                    </AppLink>
                                </MenuItem2>
                            )}
                            {!state.auth.guest && (
                                <MenuItem2 onSelect={closeUserMenu}>
                                    <AppLink
                                        href={"/cart"}
                                        className={linkClasses}
                                        onClick={closeUserMenu}
                                    >
                                        <PrimitiveLink
                                            theme={overiddenTheme}
                                            className="!no-underline"
                                        >
                                            My cart
                                        </PrimitiveLink>
                                    </AppLink>
                                </MenuItem2>
                            )}
                            {!state.auth.guest && (
                                <MenuItem2 onSelect={closeUserMenu}>
                                    <AppLink
                                        href={"/dashboard/profile"}
                                        className={linkClasses}
                                        onClick={closeUserMenu}
                                    >
                                        <PrimitiveLink
                                            theme={overiddenTheme}
                                            className="!no-underline"
                                        >
                                            My profile
                                        </PrimitiveLink>
                                    </AppLink>
                                </MenuItem2>
                            )}
                            {!state.auth.guest &&
                                (state.profile?.permissions ?? []).some((p) =>
                                    [
                                        "course:manage",
                                        "course:manage_any",
                                        "site:manage",
                                        "user:manage",
                                    ].includes(p),
                                ) && (
                                    <MenuItem2 onSelect={closeUserMenu}>
                                        <AppLink
                                            href={"/dashboard/products"}
                                            className={linkClasses}
                                            onClick={closeUserMenu}
                                        >
                                            <PrimitiveLink
                                                theme={overiddenTheme}
                                                className="!no-underline"
                                            >
                                                Manage the site
                                            </PrimitiveLink>
                                        </AppLink>
                                    </MenuItem2>
                                )}
                            {signedIn &&
                                ownLinks.map((l) => (
                                    <MenuItem2 key={`${l.label} ${l.url}`} onSelect={closeUserMenu}>
                                        <AppLink
                                            href={l.url}
                                            openInSameTab={!/^https?:/i.test(l.url)}
                                            className={linkClasses}
                                            onClick={closeUserMenu}
                                        >
                                            <PrimitiveLink theme={overiddenTheme} className="!no-underline">
                                                {l.label}
                                            </PrimitiveLink>
                                        </AppLink>
                                    </MenuItem2>
                                ))}
                            <MenuItem2 onSelect={closeUserMenu}>
                                <AppLink
                                    href={
                                        state.auth.guest ? "/login" : "/logout"
                                    }
                                    className={linkClasses}
                                    onClick={closeUserMenu}
                                >
                                    <PrimitiveLink
                                        theme={overiddenTheme}
                                        className="!no-underline"
                                    >
                                        {state.auth.guest ? "Login" : "Logout"}
                                    </PrimitiveLink>
                                </AppLink>
                            </MenuItem2>
                        </Menu>
                    </div>
                )}
                <MobileNav
                    title={state.siteinfo.title}
                    logo={state.siteinfo.logo}
                    logoHeight={state.siteinfo.logoHeight}
                    links={(settings.links as Link[]) || []}
                    linkFontWeight={linkFontWeight}
                    spacingBetweenLinks={spacingBetweenLinks}
                    theme={overiddenTheme}
                    showLoginControl={settings.showLoginControl}
                    isGuest={state.auth.guest}
                />
            </div>
        </div>
    );

    // The theme's menu-bar colours (the same ones as the side menu) colour the header, so the
    // site matches its brand; Settings can turn this off with menuBarColours: false.
    const menuBar = settings.menuBarColours !== false;
    const menuBarStyle = menuBar
        ? ({
              "--background": "var(--sidebar-background)",
              "--foreground": "var(--sidebar-foreground)",
              "--muted-foreground": "var(--sidebar-foreground)",
              "--border": "var(--sidebar-border)",
              backgroundColor: "hsl(var(--sidebar-background))",
              color: "hsl(var(--sidebar-foreground))",
          } as React.CSSProperties)
        : undefined;

    const localNav = settings.localNav;
    const visibleLocal = (localNav?.links || []).filter(
        (l) => !l.signedIn || !state.auth.guest,
    );

    return (
        <div className="sticky top-0 z-20">
        <div style={menuBarStyle}>
        <Section
            theme={overiddenTheme}
            className={clsx(
                // No line under the bar when it wears the menu-bar colours.
                isLayoutFixed && !menuBar
                    ? cardBorderWidth
                        ? `border-b-${cardBorderWidth}`
                        : "border-b"
                    : "",
                isLayoutFixed && settings.backdropBlur && "backdrop-blur-2xl",
                isLayoutFixed
                    ? settings.backdropBlur
                        ? "bg-transparent"
                        : "bg-background"
                    : "bg-transparent",
            )}
            component="header"
        >
            {settings.layout === "floating" ? (
                <div
                    className={clsx(
                        "p-2",
                        overiddenTheme?.interactives?.card?.border?.style,
                        overiddenTheme?.interactives?.card?.border?.width,
                        overiddenTheme?.interactives?.card?.border?.radius,
                        settings.backdropBlur
                            ? "backdrop-blur-2xl bg-transparent"
                            : "bg-background",
                    )}
                >
                    {mainContent}
                </div>
            ) : (
                mainContent
            )}
        </Section>
        </div>
        {localNav && (
            <nav
                aria-label={localNav.label || "Members"}
                className="border-b bg-muted"
                data-testid="local-nav"
            >
                <div
                    className="mx-auto flex items-center gap-1 overflow-x-auto"
                    style={{ maxWidth: settings.maxWidthPx || 940, minHeight: 40 }}
                >
                    {localNav.label && (
                        <span className="mr-3 border-r pr-3 text-sm font-semibold">
                            {localNav.label}
                        </span>
                    )}
                    {visibleLocal.map((l, i) => {
                        const active =
                            pathname === l.href ||
                            (l.href !== "/" && pathname?.startsWith(l.href + "/"));
                        return (
                            <AppLink
                                key={i}
                                href={l.href}
                                className="!no-underline"
                            >
                                <span
                                    className={clsx(
                                        "whitespace-nowrap rounded px-3 py-1.5 text-[0.95rem]",
                                        active
                                            ? "bg-foreground/10 font-medium"
                                            : "hover:bg-foreground/5",
                                    )}
                                >
                                    {l.label}
                                </span>
                            </AppLink>
                        );
                    })}
                </div>
            </nav>
        )}
        </div>
    );
}

function formatCompactNumber(number: number) {
    if (number >= 1000000) {
        return (number / 1000000).toFixed(1) + "M";
    } else if (number >= 1000) {
        return (number / 1000).toFixed(1) + "K";
    }
    return number.toString();
}
