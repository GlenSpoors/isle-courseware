"use client";

import React, { useContext } from "react";
import {
    AddressContext,
    ProfileContext,
    ServerConfigContext,
    SiteInfoContext,
    ThemeContext,
    TypefacesContext,
} from "@components/contexts";
import EditableWidget from "@components/public/base-layout/template/editable-widget";
import type { Profile } from "@courselit/common-models";
import { SharedHeaderContext } from "./shared-header-context";

/**
 * Shows the site's shared header (the same one as the home page: its links and the second bar)
 * above an app-style screen that has its own fixed side menu (the member dashboard, the course / album viewer).
 * The screen below is fitted to the window space that is left, and scrolls on its own. With no header
 * (it could not be read) the children are shown unchanged.
 */
export default function SharedHeaderFrame({
    headerLayout,
    children,
}: {
    headerLayout?: any[];
    children: React.ReactNode;
}) {
    const siteTheme = useContext(ThemeContext);
    const { profile } = useContext(ProfileContext);
    const siteinfo = useContext(SiteInfoContext);
    const address = useContext(AddressContext);
    const typefaces = useContext(TypefacesContext);
    const config = useContext(ServerConfigContext);

    if (!headerLayout || !headerLayout.length) return <>{children}</>;

    const state: any = {
        config,
        siteinfo,
        address,
        profile: profile as Profile,
        auth: profile?.email
            ? { guest: false, checked: true }
            : { guest: true, checked: true },
        networkAction: false,
        theme: siteTheme.theme,
        typefaces,
        message: { message: "", open: false, action: null },
    };

    return (
        <div className="lc-viewer flex h-svh flex-col">
            {/* The sidebar is fixed to the window; below the shared header it is fitted to the rest. */}
            <style>{`.lc-viewer .isle-viewer{position:relative;flex:1;min-height:0;transform:translateZ(0);overflow:hidden}.lc-viewer .isle-viewer .fixed{height:100%!important;top:0!important}.lc-viewer .isle-viewer>div{min-height:100%!important;height:100%}.lc-viewer .isle-viewer main{min-height:0!important;height:100%;overflow:auto}`}</style>
            <div className="courselit-theme bg-background">
                <EditableWidget
                    item={headerLayout[0]}
                    editing={false}
                    pageData={{ pageType: "site" }}
                    index={0}
                    state={state}
                />
            </div>
            <div className="isle-viewer">
                <SharedHeaderContext.Provider value={true}>
                    {children}
                </SharedHeaderContext.Provider>
            </div>
        </div>
    );
}
