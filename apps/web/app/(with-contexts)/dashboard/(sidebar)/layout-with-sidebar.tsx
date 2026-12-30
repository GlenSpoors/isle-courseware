"use client";

import { AppSidebar } from "@components/admin/dashboard-skeleton/app-sidebar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { ThemeContext } from "@components/contexts";
import { themes } from "@courselit/page-primitives";
import { Theme } from "@courselit/page-models";
import SharedHeaderFrame from "@components/public/shared-header-frame";

export default function LayoutWithSidebar({
    children,
    headerLayout,
}: {
    children: React.ReactNode;
    headerLayout?: any[];
}) {
    const classicTheme = themes.find((theme) => theme.id === "classic");
    const theme: Theme = {
        id: "classic",
        name: "Classic",
        theme: classicTheme!.theme,
    };

    return (
        <SharedHeaderFrame headerLayout={headerLayout}>
        <SidebarProvider className="courselit-theme bg-background">
            <AppSidebar />
            <SidebarInset className="text-foreground">
                <ThemeContext.Provider value={{ theme, setTheme: () => {} }}>
                    {children}
                </ThemeContext.Provider>
            </SidebarInset>
        </SidebarProvider>
        </SharedHeaderFrame>
    );
}
