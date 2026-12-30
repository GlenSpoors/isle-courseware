"use client";

import {
    PRODUCT_KINDS,
    configFor,
    isResource,
    kindOf,
} from "@/lib/product-kinds";
import React, { ReactNode, useContext, useEffect, useRef, useState } from "react";
import { FetchBuilder } from "@courselit/utils";
import constants from "@/config/constants";
import {
    formattedLocaleDate,
    isEnrolled,
    isLessonCompleted,
    isUnitCompleted,
} from "@ui-lib/utils";
import { CheckCircled, Circle, Lock } from "@courselit/icons";
import {
    BTN_EXIT_COURSE_TOOLTIP,
    PREVIEW_COURSE_MENU_ITEM,
    SIDEBAR_TEXT_COURSE_ABOUT,
    SIDEBAR_TEXT_COURSE_DISCUSSIONS,
} from "@ui-config/strings";
import { Profile, Constants } from "@courselit/common-models";
import {
    ProfileContext,
    SiteInfoContext,
    ThemeContext,
    AddressContext,
} from "@components/contexts";
import { CourseFrontend, GroupWithLessons } from "./helpers";
import {
    Sidebar,
    SidebarContent,
    SidebarGroup,
    SidebarGroupContent,
    SidebarGroupLabel,
    SidebarHeader,
    SidebarInset,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarProvider,
    SidebarTrigger,
    useSidebar,
} from "@components/ui/sidebar";
import { Image } from "@courselit/components-library";
import SharedHeaderFrame from "@components/public/shared-header-frame";
import { hasLook, lookCss, lookFor, lookStyle } from "@/lib/product-look";
import Link from "next/link";
import { truncate, BRAND } from "@courselit/utils";
import { SourceLink } from "@/components/public/source-link";
import { Button } from "@components/ui/button";
import {
    AppWindow,
    BookOpen,
    FileDown,
    Gamepad2,
    GraduationCap,
    Music,
    Palette,
    ChevronRight,
    Clock,
    Folder,
    LogOutIcon,
    MessageSquare,
    Scale,
} from "lucide-react";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@components/ui/tooltip";
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@components/ui/collapsible";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Caption } from "@courselit/page-primitives";
import NextThemeSwitcher from "@components/admin/next-theme-switcher";
import {
    appendCourseViewerSessionParamsToHref,
    getCourseViewerSessionParams,
    getCourseViewerReturnPath,
    setHrefQueryParam,
} from "@/lib/course-viewer-session-params";
import { Badge } from "@/components/ui/badge";
import { generateThemeStyles } from "@/lib/theme-styles";
import ProductDiscussionPanel from "@/components/public/product-discussions/panel";

function MobileStateSync() {
    const { open, setOpenMobile, isMobile } = useSidebar();
    useEffect(() => {
        setOpenMobile(open);
    }, [open, isMobile, setOpenMobile]);
    return null;
}

function DiscussionSidebarSync({
    pathname,
    router,
    searchParams,
}: {
    pathname: string | null;
    router: ReturnType<typeof useRouter>;
    searchParams: ReturnType<typeof useSearchParams>;
}) {
    const { openMobile, isMobile } = useSidebar();
    const prevOpenMobile = useRef(openMobile);
    useEffect(() => {
        if (isMobile && prevOpenMobile.current && !openMobile) {
            const params = new URLSearchParams(searchParams?.toString() || "");
            if (params.has("discussion")) {
                params.delete("discussion");
                const newPath = params.toString()
                    ? `${pathname}?${params.toString()}`
                    : pathname;
                router.push(newPath || "");
            }
        }
        prevOpenMobile.current = openMobile;
    }, [openMobile, isMobile, searchParams, pathname, router]);
    return null;
}

export default function ProductPage({
    product,
    productTheme,
    headerLayout,
    children,
}: {
    product: CourseFrontend;
    // The site's shared header widget (empty when it could not be read).
    headerLayout?: any[];
    // The theme this product is shown in (its own, its brand's, or the site's).
    productTheme?: any;
    children: React.ReactNode;
}) {
    const siteTheme = useContext(ThemeContext);
    const { profile } = useContext(ProfileContext);
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const viewerSessionParams = getCourseViewerSessionParams(searchParams);
    const exitPath = viewerSessionParams.returnTo
        ? getCourseViewerReturnPath(viewerSessionParams.returnTo)
        : isResource(product)
          ? "/dashboard/my-content/media"
          : "/dashboard/my-content/courses";
    const isDiscussionOpen = searchParams?.get("discussion") === "open";
    const router = useRouter();
    const address = useContext(AddressContext);
    // Academic policy pages: a link shows only if the course has them switched on.
    const [hasPolicies, setHasPolicies] = useState(false);
    useEffect(() => {
        let cancelled = false;
        new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload({
                query: `query ($c: String!) { p: getCoursePolicies(courseId: $c) }`,
                variables: { c: product.courseId },
            })
            .setIsGraphQLEndpoint(true)
            .build()
            .exec()
            .then((response: any) => {
                if (!cancelled) {
                    setHasPolicies(
                        !!response.p?.enabled && response.p.pages?.length > 0,
                    );
                }
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [address.backend, product.courseId]);

    const pathSegments = pathname.split("/").filter(Boolean);
    const isLessonPage =
        pathSegments.length === 4 && pathSegments[0] === "course";
    const isActualLessonPage =
        isLessonPage &&
        pathSegments[3] !== "discussions" &&
        pathSegments[3] !== "policies";
    const viewerProfile = profile?.userId ? (profile as Profile) : undefined;
    const canUseDiscussions = Boolean(
        viewerProfile &&
            product.discussions &&
            (product.isPreview || isEnrolled(product.courseId, viewerProfile)),
    );
    const showDiscussionsAction = canUseDiscussions && isActualLessonPage;
    const discussionsHref = getDiscussionHref({
        pathname,
        searchParams,
        isDiscussionOpen,
    });

    const themed = productTheme?.theme?.colors ? productTheme : null;
    const shown = lookFor({
        kind: kindOf(product),
        details: product.details,
        cover: product.featuredImage?.file,
        themeBackground: themed?.theme?.colors?.light?.background,
        themeHeadingFont: themed?.theme?.typography?.header1?.fontFamily,
    });
    const dressed = hasLook(shown);
    const content = (
        <SharedHeaderFrame headerLayout={headerLayout}>
        <SidebarProvider
            style={
                {
                    "--sidebar-width": "20rem",
                    "--sidebar-width-mobile": "20rem",
                } as React.CSSProperties
            }
            className={`courselit-theme${themed ? " isle-product-theme" : ""}`}
        >
            {themed && (
                <style>
                    {generateThemeStyles(
                        themed,
                        ".courselit-theme.isle-product-theme",
                    )}
                </style>
            )}
            <AppSidebar
                course={product}
                profile={profile || {}}
                viewerSessionParams={viewerSessionParams}
            />
            {dressed && <style>{lookCss(shown)}</style>}
            <SidebarInset
                className={`text-foreground${dressed ? " isle-look" : ""}`}
                style={dressed ? lookStyle(shown) : undefined}
            >
                <header className="flex h-12 shrink-0 items-center gap-2 px-4 justify-between text-foreground transition-all duration-200">
                    <SidebarTrigger className="-ml-1" />
                    <div className="flex items-center gap-2">
                        {product.isPreview && (
                            <Badge variant="secondary">
                                {PREVIEW_COURSE_MENU_ITEM}
                            </Badge>
                        )}
                        {showDiscussionsAction && (
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button
                                        variant={
                                            isDiscussionOpen
                                                ? "secondary"
                                                : "ghost"
                                        }
                                        size="icon"
                                        asChild
                                    >
                                        <Link
                                            href={discussionsHref}
                                            aria-label={
                                                SIDEBAR_TEXT_COURSE_DISCUSSIONS
                                            }
                                        >
                                            <MessageSquare className="h-4 w-4" />
                                        </Link>
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent>
                                    {SIDEBAR_TEXT_COURSE_DISCUSSIONS}
                                </TooltipContent>
                            </Tooltip>
                        )}
                        {hasPolicies && (
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button variant="ghost" size="icon" asChild>
                                        <Link
                                            href={`/course/${product.slug}/${product.courseId}/policies`}
                                            aria-label="Academic policies"
                                        >
                                            <Scale className="h-4 w-4" />
                                        </Link>
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent>
                                    Academic policies
                                </TooltipContent>
                            </Tooltip>
                        )}
                        {!headerLayout?.length && (
                            <NextThemeSwitcher variant="ghost" />
                        )}
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="ghost" size="icon" asChild>
                                    <Link
                                        href={exitPath}
                                        aria-label={BTN_EXIT_COURSE_TOOLTIP}
                                    >
                                        <LogOutIcon />
                                    </Link>
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                                {BTN_EXIT_COURSE_TOOLTIP}
                            </TooltipContent>
                        </Tooltip>
                    </div>
                </header>
                <div className="flex flex-1 flex-col min-h-0 min-w-0 px-4 pb-4 pt-0">
                    {children}
                </div>
            </SidebarInset>
            {isActualLessonPage && canUseDiscussions && (
                <SidebarProvider
                    open={isDiscussionOpen}
                    onOpenChange={(open) => {
                        if (!open) {
                            const params = new URLSearchParams(
                                searchParams?.toString() || "",
                            );
                            params.delete("discussion");
                            const newPath = params.toString()
                                ? `${pathname}?${params.toString()}`
                                : pathname;
                            router.push(newPath || "");
                        }
                    }}
                    style={
                        {
                            "--sidebar-width": "20rem",
                            "--sidebar-width-mobile": "28rem",
                        } as React.CSSProperties
                    }
                    className="min-h-0 w-auto"
                >
                    <MobileStateSync />
                    <DiscussionSidebarSync
                        pathname={pathname}
                        router={router}
                        searchParams={searchParams}
                    />
                    <Sidebar
                        side="right"
                        collapsible="offcanvas"
                        className="z-40"
                    >
                        <ProductDiscussionPanel
                            address={address}
                            productId={product.courseId}
                            slug={product.slug}
                            entityId={pathSegments[3]}
                            className="w-full"
                            onClose={() => {
                                const params = new URLSearchParams(
                                    searchParams?.toString() || "",
                                );
                                params.delete("discussion");
                                const newPath = params.toString()
                                    ? `${pathname}?${params.toString()}`
                                    : pathname;
                                router.push(newPath || "");
                            }}
                        />
                    </Sidebar>
                </SidebarProvider>
            )}
        </SidebarProvider>
        </SharedHeaderFrame>
    );

    // Components that read the theme (headings, buttons, text) use this product's theme too.
    return themed ? (
        <ThemeContext.Provider
            value={{ theme: themed, setTheme: siteTheme.setTheme }}
        >
            {content}
        </ThemeContext.Provider>
    ) : (
        content
    );
}

function getDiscussionHref({
    pathname,
    searchParams,
    isDiscussionOpen,
}: {
    pathname: string;
    searchParams: ReturnType<typeof useSearchParams>;
    isDiscussionOpen: boolean;
}) {
    const currentSearch = searchParams?.toString() || "";
    return setHrefQueryParam(
        currentSearch ? `${pathname}?${currentSearch}` : pathname,
        "discussion",
        isDiscussionOpen ? null : "open",
    );
}

export function AppSidebar({
    course,
    profile,
    viewerSessionParams,
    ...rest
}: {
    course: CourseFrontend;
    profile: Partial<Profile>;
    viewerSessionParams?: ReturnType<typeof getCourseViewerSessionParams>;
} & React.ComponentProps<typeof Sidebar>) {
    const siteinfo = useContext(SiteInfoContext);
    const pathname = usePathname();
    const address = useContext(AddressContext);
    const resource = isResource(course);
    // For a resource (album, book, software…) the menu is the member's library.
    const [library, setLibrary] = useState<any[]>([]);
    useEffect(() => {
        if (!resource || !profile?.userId) return;
        let cancelled = false;
        new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload(
                `query { content: getUserContent { entityType entity { id title slug type kind } } }`,
            )
            .setIsGraphQLEndpoint(true)
            .build()
            .exec()
            .then((response: any) => {
                if (!cancelled) setLibrary(response.content ?? []);
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [resource, address.backend, profile?.userId]);
    const aboutOpen = useSearchParams()?.get("about") === "1";
    const sideBarItems = resource
        ? generateResourceSideBarItems(
              course,
              library,
              pathname,
              viewerSessionParams,
              aboutOpen,
          )
        : generateSideBarItems(
              course,
              profile,
              pathname,
              viewerSessionParams,
          );
    const { theme } = useContext(ThemeContext);

    return (
        <Sidebar variant="floating" {...rest} className="bg-background">
            <SidebarHeader>
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton size="lg" asChild>
                            <Link href="/dashboard/my-content">
                                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground overflow-hidden">
                                    <Image
                                        borderRadius={1}
                                        src={siteinfo.logo?.file || ""}
                                        alt="logo"
                                        className="w-full h-full object-contain"
                                    />
                                </div>
                                <div className="grid flex-1 text-left leading-tight text-sidebar-foreground font-semibold">
                                    {siteinfo.title}
                                </div>
                            </Link>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarHeader>
            <SidebarContent className="gap-0">
                {sideBarItems.map((item, index) => (
                    <React.Fragment key={index}>
                    {item.items?.length ? (
                        <Collapsible
                            key={index}
                            asChild
                            defaultOpen={true}
                            className="group/collapsible"
                        >
                            <SidebarGroup>
                                <SidebarGroupLabel
                                    asChild
                                    className="group/label text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground text-sm"
                                >
                                    <CollapsibleTrigger
                                        asChild
                                        className="w-full mb-1"
                                    >
                                        <div>
                                            <span className="flex justify-between items-center gap-2 w-full">
                                                <TooltipProvider
                                                    delayDuration={1000}
                                                >
                                                    <span className="flex min-w-0 items-center gap-2">
                                                        {item.groupIcon ?? (
                                                            <Folder className="h-4 w-4 shrink-0 text-sidebar-foreground" />
                                                        )}
                                                        <Tooltip>
                                                            <TooltipTrigger className="min-w-0 truncate text-sidebar-foreground">
                                                                {truncate(
                                                                    item.title,
                                                                    item.badge
                                                                        ? 15
                                                                        : 26,
                                                                )}
                                                            </TooltipTrigger>
                                                            <TooltipContent>
                                                                {item.title}
                                                            </TooltipContent>
                                                        </Tooltip>
                                                    </span>
                                                </TooltipProvider>
                                                {item.badge?.text && (
                                                    <Tooltip>
                                                        <TooltipTrigger className="text-muted-foreground">
                                                            <Caption
                                                                theme={
                                                                    theme.theme
                                                                }
                                                                className="flex text-muted-foreground text-xs items-center gap-1"
                                                            >
                                                                <Clock className="w-4 h-4" />
                                                                {
                                                                    item.badge
                                                                        .text
                                                                }
                                                            </Caption>
                                                        </TooltipTrigger>
                                                        <TooltipContent>
                                                            <p>
                                                                {
                                                                    item.badge
                                                                        .description
                                                                }
                                                            </p>
                                                        </TooltipContent>
                                                    </Tooltip>
                                                )}
                                            </span>
                                            <ChevronRight className="ml-auto text-sidebar-foreground transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                                        </div>
                                    </CollapsibleTrigger>
                                </SidebarGroupLabel>
                                {item.items?.length ? (
                                    <CollapsibleContent>
                                        <SidebarGroupContent>
                                            <SidebarMenu className="ml-0 border-l-0 px-1.5">
                                                {item.items.map(
                                                    (item, index) => (
                                                        <SidebarMenuItem
                                                            key={index}
                                                        >
                                                            <SidebarMenuButton
                                                                asChild
                                                                isActive={
                                                                    item.isActive
                                                                }
                                                                className="text-sidebar-foreground"
                                                            >
                                                                <span className="flex items-center gap-2 w-full">
                                                                    {
                                                                        item.leadingIcon
                                                                    }
                                                                    <Link
                                                                        href={
                                                                            item.href
                                                                        }
                                                                        className="flex-1"
                                                                    >
                                                                        <TooltipProvider
                                                                            delayDuration={
                                                                                1000
                                                                            }
                                                                        >
                                                                            <Tooltip>
                                                                                <TooltipTrigger>
                                                                                    {truncate(
                                                                                        item.title,
                                                                                        22,
                                                                                    )}
                                                                                </TooltipTrigger>
                                                                                <TooltipContent>
                                                                                    {
                                                                                        item.title
                                                                                    }
                                                                                </TooltipContent>
                                                                            </Tooltip>
                                                                        </TooltipProvider>
                                                                    </Link>
                                                                    {item.icon}
                                                                </span>
                                                            </SidebarMenuButton>
                                                        </SidebarMenuItem>
                                                    ),
                                                )}
                                            </SidebarMenu>
                                        </SidebarGroupContent>
                                    </CollapsibleContent>
                                ) : null}
                            </SidebarGroup>
                        </Collapsible>
                    ) : (
                        <SidebarGroup key={index}>
                            <SidebarGroupContent>
                                <SidebarMenuItem key={index}>
                                    <SidebarMenuButton
                                        asChild
                                        isActive={item.isActive}
                                        tooltip={item.title}
                                        className="text-sidebar-foreground"
                                    >
                                        <Link href={item.href}>
                                            {item.icon}
                                            {item.title}
                                        </Link>
                                    </SidebarMenuButton>
                                </SidebarMenuItem>
                            </SidebarGroupContent>
                        </SidebarGroup>
                    )}
                    {item.separatorAfter && (
                        <div
                            role="separator"
                            className="mx-3 my-1 border-t border-sidebar-foreground/30"
                        />
                    )}
                    </React.Fragment>
                ))}
            </SidebarContent>
            {!siteinfo.hideCourseLitBranding && (
                <span className="flex flex-col items-center">
                    <a
                        href={BRAND.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2 py-1 mt-[10px] mb-1 border rounded-md bg-background text-foreground text-sm text-center"
                    >
                        Powered by{" "}
                        <span className="font-semibold">{BRAND.poweredBy}</span>
                    </a>
                    <span className="text-xs opacity-80" data-testid="built-on">
                        a branch of{" "}
                        <a href={BRAND.builtOnUrl} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">
                            {BRAND.builtOn}
                        </a>
                    </span>
                </span>
            )}
            <SourceLink className="mb-2" />
        </Sidebar>
    );
}

/** The icon for a kind of product: book, album (music), art, game, software, download, course. */
function kindIcon(kind: string) {
    const cls = "h-4 w-4 shrink-0";
    switch (kind) {
        case "album":
            return <Music className={cls} />;
        case "art":
            return <Palette className={cls} />;
        case "game":
            return <Gamepad2 className={cls} />;
        case "software":
            return <AppWindow className={cls} />;
        case "download":
            return <FileDown className={cls} />;
        case "course":
            return <GraduationCap className={cls} />;
        default:
            return <BookOpen className={cls} />;
    }
}

interface SidebarItem {
    /** Draw a thin line under this entry. */
    separatorAfter?: boolean;
    groupIcon?: ReactNode;
    title: string;
    href: string;
    icon?: ReactNode;
    badge?: {
        text: string;
        description: string;
    };
    isActive?: boolean;
    items?: {
        title: string;
        href: string;
        icon?: ReactNode;
        leadingIcon?: ReactNode;
        isActive?: boolean;
    }[];
}

/**
 * The menu for a resource (album, book, game, software…): no "About" page or course
 * sections. If the product has several items they are listed first, then everything
 * else the member owns, grouped by kind, so the menu doubles as the library.
 */
export function generateResourceSideBarItems(
    course: CourseFrontend,
    library: { entityType: string; entity: any }[],
    pathname: string,
    viewerSessionParams?: ReturnType<typeof getCourseViewerSessionParams>,
    aboutOpen = false,
): SidebarItem[] {
    if (!course) return [];
    const items: SidebarItem[] = [];
    const lessons = course.groups.flatMap((group) => group.lessons);
    const isAlbum = kindOf(course) === "album";
    const about = (course as any).details?.hideAbout
        ? undefined
        : configFor(kindOf(course));
    if (about) {
        const href = `/course/${course.slug}/${course.courseId}`;
        items.push({
            title: about.aboutLabel,
            href: appendCourseViewerSessionParamsToHref(
                `${href}?about=1`,
                viewerSessionParams,
            ),
            icon: <BookOpen className="h-4 w-4 shrink-0" />,
            isActive: pathname === href && (!isAlbum || aboutOpen),
        });
    }

    if (lessons.length > 1 && !isAlbum) {
        items.push({
            title: course.title,
            href: "#",
            isActive: true,
            items: lessons.map((lesson) => {
                const href = `/course/${course.slug}/${course.courseId}/${lesson.lessonId}`;
                return {
                    title: lesson.title,
                    href: appendCourseViewerSessionParamsToHref(
                        href,
                        viewerSessionParams,
                    ),
                    isActive: pathname === href,
                    leadingIcon: <BookOpen className="h-4 w-4 shrink-0" />,
                };
            }),
        });
    }

    if (lessons.length === 1 && !isAlbum) {
        const href = `/course/${course.slug}/${course.courseId}/${lessons[0].lessonId}`;
        items.push({
            title: course.title,
            href: appendCourseViewerSessionParamsToHref(
                href,
                viewerSessionParams,
            ),
            isActive: pathname === href,
            icon: kindIcon(kindOf(course)),
        });
    }

    const owned = library.filter(
        (item) =>
            String(item.entityType).toLowerCase() === "course" &&
            isResource(item.entity) &&
            item.entity.id !== course.courseId,
    );
    for (const kind of PRODUCT_KINDS) {
        const ofKind = owned.filter(
            (item) => kindOf(item.entity) === kind.value,
        );
        if (ofKind.length === 0) continue;
        items.push({
            title: `${kind.label}s`,
            groupIcon: kindIcon(kind.value),
            href: "#",
            items: ofKind.map((item) => ({
                title: item.entity.title,
                href: `/course/${item.entity.slug}/${item.entity.id}`,
                leadingIcon: kindIcon(kind.value),
            })),
        });
    }

    if (isAlbum) {
        // After "About this album", so no line comes between About and the album itself.
        items.splice(about ? 1 : 0, 0, {
            title: course.title,
            href: `/course/${course.slug}/${course.courseId}`,
            isActive:
                pathname === `/course/${course.slug}/${course.courseId}` &&
                !(about && aboutOpen),
            icon: kindIcon(kindOf(course)),
        });
    }
    // A line after the current item and after each section (not between "About" and the work itself).
    items.forEach((item) => {
        item.separatorAfter = item.title !== about?.aboutLabel;
    });
    items.push({
        title: "All my media",
        href: "/dashboard/my-content/media",
        icon: <Folder className="h-4 w-4 shrink-0" />,
    });
    return items;
}

export function generateSideBarItems(
    course: CourseFrontend,
    profile: Partial<Profile>,
    pathname: string,
    viewerSessionParams?: ReturnType<typeof getCourseViewerSessionParams>,
): SidebarItem[] {
    if (!course) return [];

    const isPreview = Boolean(course.isPreview);
    const items: SidebarItem[] = [
        {
            title: SIDEBAR_TEXT_COURSE_ABOUT,
            href: appendCourseViewerSessionParamsToHref(
                `/course/${course.slug}/${course.courseId}`,
                viewerSessionParams,
            ),
            icon: <BookOpen className="h-4 w-4 shrink-0" />,
            isActive: pathname === `/course/${course.slug}/${course.courseId}`,
        },
    ];

    if (
        course.discussions &&
        profile?.userId &&
        (course.isPreview || isEnrolled(course.courseId, profile as Profile))
    ) {
        items.push({
            title: SIDEBAR_TEXT_COURSE_DISCUSSIONS,
            href: appendCourseViewerSessionParamsToHref(
                `/course/${course.slug}/${course.courseId}/discussions`,
                viewerSessionParams,
            ),
            icon: <MessageSquare className="h-4 w-4 shrink-0" />,
            isActive:
                pathname ===
                `/course/${course.slug}/${course.courseId}/discussions`,
        });
    }

    let lastGroupDripDateInMillis = getRelativeDripAnchorMillis(
        course,
        profile,
    );

    for (const group of course.groups) {
        const groupItem: SidebarItem = {
            title: group.name,
            href: "#",
            isActive: false,
            badge: getDripLabel({
                course,
                group,
                profile,
                lastGroupDripDateInMillis,
                isPreview,
            }),
            items: [],
        };

        for (const lesson of group.lessons) {
            const isActive =
                pathname ===
                `/course/${course.slug}/${course.courseId}/${lesson.lessonId}`;
            if (isActive) {
                groupItem.isActive = true;
            }
            let lessonStatusIcon: ReactNode;
            if (!isPreview && !isResource(course)) {
                if (!profile?.userId) {
                    lessonStatusIcon = lesson.requiresEnrollment ? (
                        <Lock />
                    ) : undefined;
                } else if (isEnrolled(course.courseId, profile as Profile)) {
                    const completed =
                        String(lesson.type).toLowerCase() ===
                        Constants.LessonType.UNIT
                            ? isUnitCompleted({
                                  courseId: course.courseId,
                                  parts: lesson.parts,
                                  profile: profile as Profile,
                              })
                            : isLessonCompleted({
                                  courseId: course.courseId,
                                  lessonId: lesson.lessonId,
                                  profile: profile as Profile,
                              });
                    lessonStatusIcon = completed ? (
                        <CheckCircled />
                    ) : (
                        <Circle />
                    );
                } else {
                    lessonStatusIcon = lesson.requiresEnrollment ? (
                        <Lock />
                    ) : undefined;
                }
            }
            groupItem.items!.push({
                title: lesson.title,
                href: appendCourseViewerSessionParamsToHref(
                    `/course/${course.slug}/${course.courseId}/${lesson.lessonId}`,
                    viewerSessionParams,
                ),
                isActive,
                leadingIcon: <BookOpen className="h-4 w-4 shrink-0" />,
                icon: lessonStatusIcon,
            });
        }

        // A section with nothing in it is only of use to whoever is building the course.
        if (group.lessons.length || isPreview) items.push(groupItem);

        // Advance the cumulative relative drip cursor after computing the
        // current group's label so the current delay is counted exactly once.
        if (
            group.drip &&
            group.drip.status &&
            group.drip.type ===
                Constants.dripType[0].split("-")[0].toUpperCase() &&
            !isPreview &&
            !isGroupAccessibleToUser(course, profile, group)
        ) {
            lastGroupDripDateInMillis += group?.drip?.delayInMillis ?? 0;
        }
    }

    return items;
}

function getDripLabel({
    course,
    group,
    profile,
    lastGroupDripDateInMillis,
    isPreview,
}: {
    course: CourseFrontend;
    group: GroupWithLessons;
    profile: Partial<Profile>;
    lastGroupDripDateInMillis: number;
    isPreview: boolean;
}): { text: string; description: string } | undefined {
    if (isPreview) {
        return undefined;
    }

    if (group.drip?.status && isGroupAccessibleToUser(course, profile, group)) {
        return undefined;
    }

    if (group.drip && group.drip.status) {
        let availableLabel = "";
        let text = "";
        if (
            group.drip.type ===
            Constants.dripType[0].split("-")[0].toUpperCase()
        ) {
            const delayInMillis =
                (group?.drip?.delayInMillis ?? 0) + lastGroupDripDateInMillis;
            const daysUntilAvailable = Math.ceil(
                (delayInMillis - Date.now()) /
                    constants.relativeDripUnitInMillis,
            );
            availableLabel =
                daysUntilAvailable &&
                !isGroupAccessibleToUser(course, profile, group)
                    ? profile?.userId &&
                      isEnrolled(course.courseId, profile as Profile)
                        ? `Available in ${daysUntilAvailable} days`
                        : `Available ${daysUntilAvailable} days after enrollment`
                    : "";
            text = `${daysUntilAvailable} days`;
        } else {
            const today = new Date();
            const dripDate = new Date(group?.drip?.dateInUTC ?? "");
            const timeDiff = dripDate.getTime() - today.getTime();
            const daysDiff = Math.ceil(timeDiff / (1000 * 3600 * 24));

            availableLabel =
                daysDiff > 0 && !isGroupAccessibleToUser(course, profile, group)
                    ? `Available on ${formattedLocaleDate(dripDate)}`
                    : "";
            text = formattedLocaleDate(dripDate);
        }
        return {
            text,
            description: availableLabel,
        };
    }

    return undefined;
}

function getRelativeDripAnchorMillis(
    course: CourseFrontend,
    profile: Partial<Profile>,
): number {
    const purchase = profile?.purchases?.find(
        (purchase) => purchase.courseId === course.courseId,
    );

    if (purchase?.lastDripAt) {
        const lastDripAt = normalizeTimestamp(purchase.lastDripAt);
        if (!Number.isNaN(lastDripAt)) {
            return lastDripAt;
        }
    }

    if (purchase?.createdAt) {
        const createdAt = normalizeTimestamp(purchase.createdAt);
        if (!Number.isNaN(createdAt)) {
            return createdAt;
        }
    }

    return Date.now();
}

function normalizeTimestamp(value: string | number | Date): number {
    if (typeof value === "number") {
        return value;
    }

    if (value instanceof Date) {
        return value.getTime();
    }

    const numericValue = Number(value);
    if (!Number.isNaN(numericValue)) {
        return numericValue;
    }

    return new Date(value).getTime();
}

export function isGroupAccessibleToUser(
    course: CourseFrontend,
    profile: Partial<Profile>,
    group: GroupWithLessons,
): boolean {
    if (!group.drip || !group.drip.status) return true;

    if (!Array.isArray(profile?.purchases)) return false;
    const groupId = getGroupId(group);
    if (!groupId) return false;

    for (const purchase of profile.purchases) {
        if (purchase.courseId === course.courseId) {
            if (Array.isArray(purchase.accessibleGroups)) {
                const accessibleGroupIds = purchase.accessibleGroups
                    .map((id) =>
                        id === null || id === undefined ? "" : String(id),
                    )
                    .filter(Boolean);
                if (accessibleGroupIds.includes(groupId)) {
                    return true;
                }
            }
        }
    }

    return false;
}

function getGroupId(group: GroupWithLessons): string | undefined {
    const value =
        (group as GroupWithLessons & { _id?: unknown }).id ??
        (group as GroupWithLessons & { _id?: unknown })._id;
    if (value === null || value === undefined) {
        return undefined;
    }

    return String(value);
}
