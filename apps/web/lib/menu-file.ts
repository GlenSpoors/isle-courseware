/**
 * A menu file: the menu, social links and footer of another website kept by the same people, brought into this site's header and
 * footer (Connections page), so they are set once. The file is JSON:
 *   { "kind": "site-frame", "menu": [{ "label", "href", "newTab"?, "children"?: [...] }], "socials": { "youtube": "https://…" },
 *     "footer": [{ "name", "links": [{ "label", "href"? }] }],
 *     "footerLook": { "background": "#000000", "text": "#ffffff", "image"?: "https://…", "shade"?: 0-95, "shadeColor"? } }
 * A footer line without an "href" is plain words, such as a business number.
 */
import { cleanFooterLook, type FooterLook } from "@courselit/utils";

export interface FrameLink {
    label: string;
    href: string;
    /** The link opens in a new tab (an outside address). */
    newTab?: boolean;
    children?: FrameLink[];
}
export interface SiteFrame {
    menu: FrameLink[];
    socials: Record<string, string>;
    footer: { name: string; links: FrameLink[] }[];
    footerLook?: FooterLook;
}

export const SOCIAL_KINDS = [
    "facebook",
    "twitter",
    "instagram",
    "youtube",
    "linkedin",
    "discord",
    "github",
];

const text = (value: unknown, max: number) =>
    String(value ?? "")
        .replace(/[\u0000-\u001f\u007f]+/g, " ")
        .trim()
        .slice(0, max);

/** Where to read: a website's own address stands for the menu file it publishes. Anything longer is read as it is. */
export function menuFileAt(address: string): string {
    const url = new URL(address);
    return url.pathname === "/" ? url.origin + "/site-frame.json" : address;
}

/** A web or email address, or a path on this site. Anything else (script addresses above all) is refused. */
export function safeHref(value: unknown): string {
    const href = String(value ?? "").trim();
    if (!href || href.length > 600 || /[\s<>"\\]/.test(href)) return "";
    if (/^(https?:\/\/|mailto:|tel:)/i.test(href)) return href;
    return /^\/(?!\/)/.test(href) ? href : "";
}

const list = (value: unknown, max: number): any[] =>
    Array.isArray(value) ? value.slice(0, max) : [];

function link(value: any): FrameLink | null {
    const label = text(value?.label, 80);
    const href = safeHref(value?.href);
    if (!label || !href) return null;
    return value?.newTab === true && /^https?:\/\//i.test(href) ? { label, href, newTab: true } : { label, href };
}

/** A line of a footer column: a link, or plain words. One with an address that is refused is left out, not shown as words. */
const line = (value: any): FrameLink | null => {
    const label = text(value?.label, 80);
    return label && !value?.href ? { label, href: "" } : link(value);
};

/** Reads a menu file, keeping only what is understood and safe. */
export function parseFrame(input: unknown): SiteFrame {
    const data: any = input;
    if (!data || typeof data !== "object" || data.kind !== "site-frame") {
        throw new Error(
            "That is not a menu file (site-frame.json).",
        );
    }
    const menu = list(data.menu, 12)
        .map((item) => {
            const top = link(item);
            if (!top) return null;
            const children = list(item.children, 12)
                .map(link)
                .filter(Boolean) as FrameLink[];
            return children.length ? { ...top, children } : top;
        })
        .filter(Boolean) as FrameLink[];
    const socials: Record<string, string> = {};
    for (const kind of SOCIAL_KINDS) {
        const href = safeHref(data.socials?.[kind]);
        if (/^https?:/i.test(href)) socials[kind] = href;
    }
    const footer = list(data.footer, 6)
        .map((column) => ({
            name: text(column?.name, 60),
            links: list(column?.links, 15)
                .map(line)
                .filter(Boolean) as FrameLink[],
        }))
        .filter((column) => column.name && column.links.length);
    const footerLook = cleanFooterLook(data.footerLook);
    return { menu, socials, footer, ...(footerLook ? { footerLook } : {}) };
}

export interface FrameParts {
    menu?: boolean;
    socials?: boolean;
    footer?: boolean;
    look?: boolean;
}

/** This site's own footer columns: every link in them stays on this site (its Terms and Privacy). */
const ownColumn = (column: any) => {
    const links = (column?.links || []).filter((l: any) => l.href);
    return !!links.length && links.every((l: any) => /^\/(?!\/)/.test(String(l.href)));
};

/** The shared header and footer with the chosen parts taken from the file. Everything else about them is kept. `host`: this site's name. */
export function applyFrame(
    widgets: any,
    frame: SiteFrame,
    parts: FrameParts,
    host = "",
): any {
    const next = JSON.parse(JSON.stringify(widgets || {}));
    const header = next.header?.settings;
    const footer = next.footer?.settings;
    // An empty list in the file never wipes what is there.
    if (parts.menu && header && frame.menu.length) {
        header.links = frame.menu.map((item) => ({
            label: item.label,
            href: item.href,
            isButton: false,
            isPrimary: false,
            ...(item.newTab ? { newTab: true } : {}),
            ...(item.children ? { children: item.children } : {}),
        }));
    }
    if (parts.socials && footer && Object.keys(frame.socials).length) {
        footer.socials = {
            ...Object.fromEntries(SOCIAL_KINDS.map((kind) => [kind, ""])),
            ...frame.socials,
        };
    }
    if (parts.footer && footer && frame.footer.length) {
        const named = new Set(frame.footer.map((c) => c.name.toLowerCase()));
        // The file may link to this site's own pages by their full address: the same links are not shown twice.
        const place = (href: string) => (host && href.replace(/^https?:\/\//i, "").toLowerCase().startsWith(host.toLowerCase() + "/") ? href.replace(/^https?:\/\/[^/]+/i, "") : href);
        const there = new Set(frame.footer.flatMap((c) => c.links.map((l) => place(l.href))));
        const own = (footer.sections || []).filter(
            (c: any) =>
                ownColumn(c) && !named.has(String(c.name).toLowerCase()) && !c.links.every((l: any) => there.has(l.href)),
        );
        footer.sections = [...frame.footer, ...own];
    }
    if (parts.look && footer && frame.footerLook) footer.look = frame.footerLook;
    return next;
}
