import DashboardContent from "@components/admin/dashboard-content";
import { FEED_HEADER } from "@ui-config/strings";
import type { Metadata, ResolvingMetadata } from "next";
import { ReactNode } from "react";

export async function generateMetadata(
    _: any,
    parent: ResolvingMetadata,
): Promise<Metadata> {
    return {
        title: `${FEED_HEADER} | ${(await parent)?.title?.absolute}`,
    };
}

const breadcrumbs = [{ label: FEED_HEADER, href: "#" }];

export default function Layout({ children }: { children: ReactNode }) {
    return (
        <DashboardContent breadcrumbs={breadcrumbs}>
            {children}
        </DashboardContent>
    );
}
