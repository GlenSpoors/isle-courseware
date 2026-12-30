import { WidgetDefaultSettings } from "@courselit/common-models";

export type Layout = "fixed" | "floating";

export interface Link {
    label: string;
    href: string;
    isButton?: boolean;
    isPrimary?: boolean;
    /** Open in a new tab (outside addresses only, e.g. another website). */
    newTab?: boolean;
    id: string;
    // Links shown in a drop-down under this one (from the website's menu file, not yet in the editor form).
    children?: { label: string; href: string; newTab?: boolean }[];
}

export default interface Settings extends WidgetDefaultSettings {
    links: Link[];
    linkAlignment: "left" | "right" | "center";
    showLoginControl: boolean;
    linkFontWeight: "font-normal" | "font-light" | "font-bold";
    spacingBetweenLinks: number;
    githubRepo?: string;
    showGithubStars?: boolean;
    layout?: Layout;
    backdropBlur?: boolean;
    menuBarColours?: boolean;
    /** Width of the header's content in px (default 940 = 980 less 20 px side padding). */
    maxWidthPx?: number;
    /** Show the site title beside the logo (off by default: the logo alone). */
    showTitle?: boolean;
    /** Where the logo leads (default "/"): the main website's home, so the logo means the same on both sites. */
    logoHref?: string;
    /** Show a separate "My content" link in the bar (off: it is in the account menu and the side menu). */
    myContentLink?: boolean;
    /** The icons in the bar, in order, left to right (ids from HEADER_ICONS). An id left out is not shown. Default: all. */
    headerIcons?: string[];
    /** A second, local level under the main bar, e.g. { label: "Members", links: [{label, href, signedIn?}] }. */
    localNav?: {
        label?: string;
        links: { label: string; href: string; signedIn?: boolean }[];
    };
}

/** The icons the bar can show at the right, and what each is. The cart shows only when there is something in it. */
export const HEADER_ICONS: { id: string; label: string }[] = [
    { id: "theme", label: "Light / dark switch" },
    { id: "cart", label: "Cart" },
    { id: "media", label: "My Media" },
    { id: "courses", label: "My Courses" },
    { id: "feed", label: "My Feed" },
    { id: "calendar", label: "My Calendar" },
    { id: "notifications", label: "Notifications" },
];
export const DEFAULT_HEADER_ICONS = HEADER_ICONS.map((i) => i.id);
