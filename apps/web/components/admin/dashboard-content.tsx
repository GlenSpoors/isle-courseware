"use client";

import { ProfileContext } from "@components/contexts";
import { NotificationsViewer } from "@components/notifications-viewer";
import {
    Breadcrumb,
    BreadcrumbItem,
    BreadcrumbLink,
    BreadcrumbList,
    BreadcrumbPage,
    BreadcrumbSeparator,
} from "@components/ui/breadcrumb";
import { Separator } from "@components/ui/separator";
import { SidebarTrigger } from "@components/ui/sidebar";
import { checkPermission } from "@courselit/utils";
import Link from "next/link";
import CartIcon from "@components/public/cart-icon";
import { Fragment, ReactNode, useContext } from "react";
import LoadingScreen from "./loading-screen";
import PermissionError from "./permission-error";

import NextThemeSwitcher from "./next-theme-switcher";
import { SharedHeaderContext } from "@components/public/shared-header-context";
import { SaveBar, UnsavedChangesGuard } from "./unsaved-changes";

export default function DashboardContent({
    breadcrumbs,
    children,
    permissions = [],
}: {
    breadcrumbs: {
        label: string;
        href: string;
    }[];
    children: ReactNode;
    permissions?: string[];
}) {
    const { profile } = useContext(ProfileContext);
    const underSiteHeader = useContext(SharedHeaderContext);

    if (!profile || !profile.userId) {
        return <LoadingScreen />;
    }

    return (
        <>
            <header className="flex h-12 shrink-0 items-center gap-2">
                <div className="flex items-center gap-2 px-4">
                    <SidebarTrigger className="-ml-1" />
                    <Separator orientation="vertical" className="mr-2 h-4" />
                    {breadcrumbs.length > 0 && (
                        <Breadcrumb>
                            <BreadcrumbList>
                                {breadcrumbs.map((breadcrumb, index) => (
                                    <Fragment key={index}>
                                        {index < breadcrumbs.length - 1 && (
                                            <>
                                                <BreadcrumbItem className="hidden md:block">
                                                    <BreadcrumbLink asChild>
                                                        <Link
                                                            href={
                                                                breadcrumb.href
                                                            }
                                                        >
                                                            {breadcrumb.label}
                                                        </Link>
                                                    </BreadcrumbLink>
                                                </BreadcrumbItem>
                                                <BreadcrumbSeparator className="hidden md:block" />
                                            </>
                                        )}
                                        {index === breadcrumbs.length - 1 && (
                                            <BreadcrumbItem>
                                                <BreadcrumbPage>
                                                    {breadcrumb.label}
                                                </BreadcrumbPage>
                                            </BreadcrumbItem>
                                        )}
                                    </Fragment>
                                ))}
                                {/* <BreadcrumbItem className="hidden md:block">
                                    <BreadcrumbLink href="#">
                                        Building Your Application
                                    </BreadcrumbLink>
                                </BreadcrumbItem>
                                <BreadcrumbSeparator className="hidden md:block" />
                                <BreadcrumbItem>
                                    <BreadcrumbPage>
                                        Data Fetching
                                    </BreadcrumbPage>
                                </BreadcrumbItem> */}
                            </BreadcrumbList>
                        </Breadcrumb>
                    )}
                </div>
                {!underSiteHeader && (
                    <div className="ml-auto flex items-center gap-2 px-3">
                        <NextThemeSwitcher variant="ghost" />
                        <CartIcon />
                        <NotificationsViewer />
                    </div>
                )}
            </header>
            <UnsavedChangesGuard />
            <div className="flex flex-1 flex-col gap-3 p-4 pt-0">
                <SaveBar position="top" />
                {permissions.length > 0 ? (
                    checkPermission(profile.permissions!, permissions) ? (
                        children
                    ) : (
                        <PermissionError missingPermissions={permissions} />
                    )
                ) : (
                    children
                )}
                <SaveBar position="bottom" />
            </div>
        </>
    );
}
