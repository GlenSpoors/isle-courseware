import LayoutWithSidebar from "./layout-with-sidebar";
import { headers } from "next/headers";
import { getAddressFromHeaders } from "@/app/actions";
import { getHeaderLayout } from "@/lib/shared-header";

export default async function Layout({
    children,
}: {
    children: React.ReactNode;
}) {
    const address = await getAddressFromHeaders(headers);
    const headerLayout = await getHeaderLayout(address);
    return (
        <LayoutWithSidebar headerLayout={headerLayout}>
            {children}
        </LayoutWithSidebar>
    );
}
