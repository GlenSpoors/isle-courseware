"use client";

import {
    BookOpen,
    Box,
    CalendarDays,
    Eye,
    Flag,
    ExternalLink,
    Globe,
    GraduationCap,
    Brush,
    LifeBuoy,
    Mail,
    MessageCircleHeart,
    Briefcase as ImageIcon,
    Rss,
    Settings,
    Tag,
    Target,
    Text,
    Users,
} from "lucide-react";

import { NavMain } from "@components/admin/dashboard-skeleton/nav-main";
import { NavProjects } from "@components/admin/dashboard-skeleton/nav-projects";
import { NavUser } from "@components/admin/dashboard-skeleton/nav-user";
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarRail,
} from "@/components/ui/sidebar";
import Link from "next/link";
import { Image } from "@courselit/components-library";
import { AddressContext, ProfileContext, SiteInfoContext } from "@components/contexts";
import { FetchBuilder } from "@courselit/utils";
import { checkPermission } from "@courselit/utils";
import { Profile, UIConstants } from "@courselit/common-models";
import {
    BROADCASTS,
    FEED_HEADER,
    GET_SET_UP,
    MY_COURSES_HEADER,
    MY_MEDIA_HEADER,
    SEQUENCES,
    SIDEBAR_MENU_BLOGS,
    SIDEBAR_MENU_MAILS,
    SIDEBAR_MENU_PAGES,
    SIDEBAR_MENU_SETTINGS,
    SIDEBAR_MENU_USERS,
    SITE_CUSTOMISATIONS_SETTING_HEADER,
    SITE_MISCELLANEOUS_SETTING_HEADER,
    SITE_LOGIN_PROVIDERS_HEADER,
    SITE_SOCIAL_ACCOUNTS_HEADER,
    SITE_SETTINGS_SECTION_GENERAL,
    SITE_SETTINGS_SECTION_MAILS,
    SITE_SETTINGS_SECTION_PAYMENT,
    TEMPLATES,
} from "@ui-config/strings";
import { NavSecondary } from "./nav-secondary";
import { SourceLink } from "@/components/public/source-link";
import { usePathname, useSearchParams } from "next/navigation";
import { ComponentProps, useContext, useEffect, useState } from "react";
import { CircularProgress } from "@components/circular-progress";
import { hasPermissionToAccessSetupChecklist } from "@/lib/utils";
import { ADMIN_PERMISSIONS } from "@ui-config/constants";
import { getSetupChecklist } from "@/app/(with-contexts)/dashboard/(sidebar)/action";
const { permissions } = UIConstants;

export function AppSidebar({ ...props }: ComponentProps<typeof Sidebar>) {
    const siteInfo = useContext(SiteInfoContext);
    const { profile } = useContext(ProfileContext);
    const path = usePathname();
    const searchParams = useSearchParams();
    const tab = searchParams?.get("tab");
    const [checklist, setChecklist] = useState<string[]>([]);
    const [totalChecklistItems, setTotalChecklistItems] = useState<number>(0);
    const [showMarks, setShowMarks] = useState(false);
    const [links, setLinks] = useState<{ label: string; url: string }[]>([]);
    const address = useContext(AddressContext);
    // The Feed shows community posts, so it is only offered when there are communities.

    // Marks are shown to admins, staff and people who own a course that has an assessment.
    useEffect(() => {
        if (!profile?.userId) return;
        (async () => {
            try {
                const response = await new FetchBuilder()
                    .setUrl(`${address.backend}/api/graph`)
                    .setPayload({ query: `query { a: getMarksAccess }` })
                    .setIsGraphQLEndpoint(true)
                    .build()
                    .exec();
                setShowMarks(!!response.a);
            } catch {
                setShowMarks(false);
            }
        })();
    }, [profile?.userId, address.backend]);


    // Links the site adds to its own menus (the Connections page): only the ones this person is to see come back.
    useEffect(() => {
        if (!profile?.userId) return;
        fetch("/api/me/links")
            .then((r) => (r.ok ? r.json() : { links: [] }))
            .then((d) => setLinks(d.links || []))
            .catch(() => {});
    }, [profile?.userId]);

    useEffect(() => {
        const loadChecklist = async () => {
            try {
                const setupChecklist = await getSetupChecklist();
                if (!setupChecklist) {
                    return;
                }
                setChecklist(setupChecklist.checklist);
                setTotalChecklistItems(setupChecklist.total);
            } catch (error) {}
        };

        if (
            profile &&
            profile.userId &&
            hasPermissionToAccessSetupChecklist(profile.permissions!)
        ) {
            loadChecklist();
        }
    }, [profile]);

    if (!profile) {
        return null;
    }

    const { navMainItems, navProjectItems, navSecondaryItems } =
        getSidebarItems({
            profile,
            path,
            tab,
            checklist,
            totalChecklistItems,
            showFeed: true,
            showMarks,
        });

    return (
        <Sidebar collapsible="icon" {...props}>
            <SidebarHeader>
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton size="lg" asChild>
                            <Link href="/">
                                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground overflow-hidden">
                                    <Image
                                        borderRadius={1}
                                        src={siteInfo.logo?.file || ""}
                                        alt="logo"
                                        className="w-full h-full object-cover"
                                    />
                                </div>
                                <div className="grid flex-1 text-left text-sm leading-tight">
                                    <span className="truncate font-semibold">
                                        {siteInfo.title}
                                    </span>
                                </div>
                            </Link>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarHeader>
            <SidebarContent>
                <NavProjects projects={navProjectItems} />
                {groupManageItems(navMainItems).map((g) => (
                    <NavMain key={g.label} label={g.label} items={g.items} />
                ))}
                <NavSecondary
                    items={[
                        ...links.map((l) => ({ title: l.label, url: l.url, icon: <ExternalLink />, external: /^https?:/i.test(l.url) })),
                        ...navSecondaryItems,
                    ]}
                    className="mt-auto"
                />
            </SidebarContent>
            <SidebarFooter>
                <NavUser />
                <SourceLink className="group-data-[collapsible=icon]:hidden" />
            </SidebarFooter>
            <SidebarRail />
        </Sidebar>
    );
}

/**
 * The Manage links in four groups, so an admin finds them by what they are for : products and sales,
 * people and messages, the site's content, the site's settings. Each group keeps this order; a link not listed here goes
 * at the end of the last group.
 */
const MANAGE_GROUPS: { label: string; titles: string[] }[] = [
    { label: "Products and sales", titles: ["Overview", "Products", "Pricing plans", "Memberships", "Orders", "Printing", "Payments"] },
    { label: "People and messages", titles: [SIDEBAR_MENU_USERS, SIDEBAR_MENU_MAILS, "Communities", "Reports", "Held and blocked"] },
    { label: "Site content", titles: [SIDEBAR_MENU_PAGES, SIDEBAR_MENU_BLOGS, "Files", "Themes", "Preview site"] },
    { label: "Site settings", titles: [SIDEBAR_MENU_SETTINGS, "Connections", "Records"] },
];

export function groupManageItems(items: any[]) {
    const placed = new Set<any>();
    const groups = MANAGE_GROUPS.map((g) => {
        const list = g.titles.map((t) => items.find((i) => i.title === t)).filter(Boolean);
        list.forEach((i) => placed.add(i));
        return { label: g.label, items: list };
    });
    const rest = items.filter((i) => !placed.has(i));
    if (rest.length) groups[groups.length - 1].items.push(...rest);
    return groups.filter((g) => g.items.length);
}

function getSidebarItems({
    profile,
    checklist = [],
    totalChecklistItems = 0,
    path,
    tab,
    showFeed,
    showMarks,
}: {
    showFeed?: boolean;
    showMarks?: boolean;
    profile: Partial<Profile>;
    checklist: string[];
    totalChecklistItems: number;
    path?: string | null;
    tab?: string | null;
}) {
    const navMainItems: any[] = [];

    if (
        checkPermission(profile.permissions!, [
            permissions.manageCourse,
            permissions.manageAnyCourse,
        ])
    ) {
        navMainItems.push({
            title: "Overview",
            url: "/dashboard/overview",
            icon: Target,
            isActive: path === "/dashboard/overview",
        });
        navMainItems.push({
            title: "Products",
            url: "/dashboard/products",
            icon: Box,
            isActive:
                path === "/dashboard/products" ||
                path?.startsWith("/dashboard/product"),
            items: [],
        });
        navMainItems.push({
            title: "Memberships",
            url: "/dashboard/memberships",
            icon: Tag,
            isActive: path === "/dashboard/memberships",
            items: [],
        });
        navMainItems.push({
            title: "Orders",
            url: "/dashboard/orders",
            icon: Box,
            isActive: path === "/dashboard/orders",
            items: [],
        });
        navMainItems.push({
            title: "Printing",
            url: "/dashboard/printing",
            icon: Box,
            isActive: path === "/dashboard/printing",
            items: [],
        });
        navMainItems.push({
            title: "Payments",
            url: "/dashboard/payments",
            icon: Tag,
            isActive: path === "/dashboard/payments",
            items: [],
        });
        if (profile.permissions!.includes(permissions.manageSettings)) {
            navMainItems.push({
                title: "Records",
                url: "/dashboard/records",
                icon: Text,
                isActive: path === "/dashboard/records",
                items: [],
            });
        }
        if (profile.permissions!.includes(permissions.manageSite)) {
            navMainItems.push({
                title: "Files",
                url: "/dashboard/files",
                icon: Box,
                isActive: path === "/dashboard/files",
                items: [],
            });
            navMainItems.push({
                title: "Held and blocked",
                url: "/dashboard/held",
                icon: Box,
                isActive: path === "/dashboard/held",
                items: [],
            });
        }
        if (profile.permissions!.includes(permissions.manageSite) || profile.permissions!.includes(permissions.manageUsers)) {
            navMainItems.push({
                title: "Reports",
                url: "/dashboard/reports",
                icon: Flag,
                isActive: path === "/dashboard/reports",
                items: [],
            });
        }
        navMainItems.push({
            title: "Pricing plans",
            url: "/dashboard/pricing-plans",
            icon: Tag,
            isActive: path === "/dashboard/pricing-plans",
            items: [],
        });
    }
    if (checkPermission(profile.permissions!, [permissions.manageCommunity])) {
        navMainItems.push({
            title: "Communities",
            beta: true,
            url: "/dashboard/communities",
            icon: MessageCircleHeart,
            isActive: path === "/dashboard/communities",
            items: [],
        });
    }
    if (checkPermission(profile.permissions!, [permissions.publishCourse])) {
        navMainItems.push({
            title: SIDEBAR_MENU_BLOGS,
            url: "/dashboard/blogs",
            icon: Text,
            isActive:
                path === "/dashboard/blogs" ||
                path?.startsWith("/dashboard/blog"),
            items: [],
        });
    }
    if (profile.permissions!.includes(permissions.manageSite)) {
        navMainItems.push({
            title: SIDEBAR_MENU_PAGES,
            url: "/dashboard/pages",
            icon: Globe,
            isActive:
                path === "/dashboard/pages" ||
                path?.startsWith("/dashboard/page"),
            items: [],
        });
        navMainItems.push({
            title: "Themes",
            url: "/dashboard/themes",
            icon: Brush,
            isActive: path === "/dashboard/themes",
            items: [],
        });
        navMainItems.push({
            title: "Preview site",
            url: "/dashboard/site-preview",
            icon: Eye,
            isActive: path === "/dashboard/site-preview",
            items: [],
        });
        navMainItems.push({
            title: "Connections",
            url: "/dashboard/connections",
            icon: ExternalLink,
            isActive: path === "/dashboard/connections",
            items: [],
        });
    }
    if (profile.permissions!.includes(permissions.manageUsers)) {
        navMainItems.push({
            title: SIDEBAR_MENU_USERS,
            url: "#",
            icon: Users,
            isActive: path?.startsWith("/dashboard/users"),
            items: [
                {
                    title: "All users",
                    url: "/dashboard/users",
                    isActive: path === "/dashboard/users",
                },
                {
                    title: "Tags",
                    url: "/dashboard/users/tags",
                    isActive: path === "/dashboard/users/tags",
                },
            ],
        });
        navMainItems.push({
            title: SIDEBAR_MENU_MAILS,
            beta: true,
            url: "#",
            icon: Mail,
            isActive:
                path?.startsWith("/dashboard/mails") ||
                path?.startsWith("/dashboard/mail"),
            items: [
                {
                    title: BROADCASTS,
                    url: `/dashboard/mails?tab=${BROADCASTS}`,
                    isActive:
                        `${path}?tab=${tab}` ===
                        `/dashboard/mails?tab=${BROADCASTS}`,
                },
                {
                    title: SEQUENCES,
                    url: `/dashboard/mails?tab=${SEQUENCES}`,
                    isActive:
                        `${path}?tab=${tab}` ===
                        `/dashboard/mails?tab=${SEQUENCES}`,
                },
                {
                    title: TEMPLATES,
                    url: `/dashboard/mails?tab=${TEMPLATES}`,
                    isActive:
                        `${path}?tab=${tab}` ===
                        `/dashboard/mails?tab=${TEMPLATES}`,
                },
            ],
        });
    }
    if (profile.permissions!.includes(permissions.manageSettings)) {
        const items = [
            {
                title: SITE_SETTINGS_SECTION_GENERAL,
                url: `/dashboard/settings?tab=${SITE_SETTINGS_SECTION_GENERAL}`,
                isActive:
                    `${path}?tab=${tab}` ===
                    `/dashboard/settings?tab=${SITE_SETTINGS_SECTION_GENERAL}`,
            },
            {
                title: SITE_SETTINGS_SECTION_PAYMENT,
                url: `/dashboard/settings?tab=${SITE_SETTINGS_SECTION_PAYMENT}`,
                isActive:
                    `${path}?tab=${tab}` ===
                    `/dashboard/settings?tab=${SITE_SETTINGS_SECTION_PAYMENT}`,
            },
            {
                title: SITE_SETTINGS_SECTION_MAILS,
                url: `/dashboard/settings?tab=${SITE_SETTINGS_SECTION_MAILS}`,
                isActive:
                    `${path}?tab=${tab}` ===
                    `/dashboard/settings?tab=${SITE_SETTINGS_SECTION_MAILS}`,
            },
            {
                title: SITE_CUSTOMISATIONS_SETTING_HEADER,
                url: `/dashboard/settings?tab=${encodeURIComponent(SITE_CUSTOMISATIONS_SETTING_HEADER)}`,
                isActive:
                    `${path}?tab=${tab}` ===
                    `/dashboard/settings?tab=${SITE_CUSTOMISATIONS_SETTING_HEADER}`,
            },
            {
                title: SITE_MISCELLANEOUS_SETTING_HEADER,
                url: `/dashboard/settings?tab=${SITE_MISCELLANEOUS_SETTING_HEADER}`,
                isActive:
                    `${path}?tab=${tab}` ===
                    `/dashboard/settings?tab=${SITE_MISCELLANEOUS_SETTING_HEADER}`,
            },
            {
                title: SITE_LOGIN_PROVIDERS_HEADER,
                url: `/dashboard/settings?tab=${SITE_LOGIN_PROVIDERS_HEADER}`,
                isActive:
                    `${path}?tab=${tab}` ===
                    `/dashboard/settings?tab=${SITE_LOGIN_PROVIDERS_HEADER}`,
            },
            {
                title: SITE_SOCIAL_ACCOUNTS_HEADER,
                url: `/dashboard/settings?tab=${SITE_SOCIAL_ACCOUNTS_HEADER}`,
                isActive:
                    `${path}?tab=${tab}` ===
                    `/dashboard/settings?tab=${SITE_SOCIAL_ACCOUNTS_HEADER}`,
            },
        ];
        navMainItems.push({
            title: SIDEBAR_MENU_SETTINGS,
            url: "#",
            icon: Settings,
            isActive: path?.startsWith("/dashboard/settings"),
            items,
        });
    }

    const navSecondaryItems: any[] = [];
    if (
        profile &&
        profile.permissions &&
        checkPermission(profile.permissions, ADMIN_PERMISSIONS)
    ) {
        if (totalChecklistItems && checklist.length) {
            navSecondaryItems.push({
                title: GET_SET_UP,
                url: "/dashboard/get-set-up",
                icon: (
                    <CircularProgress
                        strokeWidth={4}
                        value={
                            ((totalChecklistItems - checklist.length) /
                                totalChecklistItems) *
                            100
                        }
                    />
                ),
                isActive: path === "/dashboard/get-set-up",
            });
        }
        navSecondaryItems.push({
            title: "Support",
            url: "/dashboard/support",
            icon: <LifeBuoy />,
            isActive: path === "/dashboard/support",
        });
    }
    const navProjectItems = [
        {
            name: MY_MEDIA_HEADER,
            url: "/dashboard/my-content/media",
            icon: ImageIcon,
            isActive: path === "/dashboard/my-content/media",
        },
        {
            name: MY_COURSES_HEADER,
            url: "/dashboard/my-content/courses",
            icon: BookOpen,
            isActive: path === "/dashboard/my-content/courses",
        },
        ...(showFeed
            ? [
                  {
                      name: FEED_HEADER,
                      url: "/dashboard/feed",
                      icon: Rss,
                      isActive: path === "/dashboard/feed",
                  },
              ]
            : []),
        {
            name: "My Calendar",
            url: "/dashboard/calendar",
            icon: CalendarDays,
            isActive: !!path && path.startsWith("/dashboard/calendar"),
        },
        ...(showMarks
            ? [
                  {
                      name: "My Marks",
                      url: "/dashboard/marks",
                      icon: GraduationCap,
                      isActive: !!path && path.startsWith("/dashboard/marks"),
                  },
              ]
            : []),
        {
            name: "Report a problem",
            url: "/dashboard/report",
            icon: Flag,
            isActive: path === "/dashboard/report",
        },
    ];

    return { navMainItems, navSecondaryItems, navProjectItems };
}
