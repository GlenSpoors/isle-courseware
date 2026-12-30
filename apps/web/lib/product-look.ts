import type { CSSProperties } from "react";
import type { CarouselItem } from "@/lib/carousel";

/**
 * How one product looks: a background picture or colour behind it, how its headings are lettered, the colour of its
 * panels, and pictures to set beside the title. Used by the product page, the album page and the course viewer.
 * Nothing here is required: an empty look leaves the theme as it is (an album then gets its cover as the background).
 */
export interface ProductLook {
    bgColor?: string;
    // How much the background picture is darkened, 0 to 95 per cent.
    overlay?: number;
    textColor?: string;
    panelColor?: string;
    headingFont?: string;
    headingColor?: string;
    // The main title's size in pixels on a wide screen.
    headingSize?: number;
    headingAlign?: "left" | "center" | "right";
    // A band of colour behind the main title.
    headingPanel?: string;
    // Albums: show the extra pictures (back cover, photos) under the player. On unless switched off.
    showPictures?: boolean;
    pictures?: { items: LookPicture[] };
}

export type LookRole = "background" | "left" | "right";
export type LookPicture = CarouselItem & { role: LookRole };

export const LOOK_ROLES: LookRole[] = ["background", "left", "right"];

export const LOOK_FONTS: { value: string; label: string }[] = [
    ["alegreya", "Alegreya (storybook serif)"],
    ["playfair-display", "Playfair Display (elegant serif)"],
    ["merriweather", "Merriweather (reading serif)"],
    ["source-serif-4", "Source Serif (book serif)"],
    ["roboto-slab", "Roboto Slab (slab serif)"],
    ["montserrat", "Montserrat (clean)"],
    ["raleway", "Raleway (light, airy)"],
    ["poppins", "Poppins (round)"],
    ["quicksand", "Quicksand (soft)"],
    ["nunito", "Nunito (friendly)"],
    ["oswald", "Oswald (tall)"],
    ["bebas-neue", "Bebas Neue (poster capitals)"],
    ["lato", "Lato (plain)"],
    ["inter", "Inter (plain)"],
].map(([value, label]) => ({ value, label }));

const COLOUR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const colour = (value: unknown) =>
    typeof value === "string" && COLOUR.test(value.trim())
        ? value.trim().toLowerCase()
        : undefined;
const within = (value: unknown, low: number, high: number) => {
    if (value === "" || value === null || value === undefined) return undefined;
    const n = Math.round(Number(value));
    return Number.isFinite(n) ? Math.max(low, Math.min(high, n)) : undefined;
};

/** The look's settings (not its pictures), with anything unexpected left out. */
export function cleanLookValues(raw: any): ProductLook {
    const look: ProductLook = {};
    for (const key of ["bgColor", "textColor", "panelColor", "headingColor", "headingPanel"] as const) {
        const value = colour(raw?.[key]);
        if (value) look[key] = value;
    }
    const overlay = within(raw?.overlay, 0, 95);
    if (overlay !== undefined) look.overlay = overlay;
    const size = within(raw?.headingSize, 20, 120);
    if (size !== undefined) look.headingSize = size;
    if (LOOK_FONTS.some((f) => f.value === raw?.headingFont)) look.headingFont = raw.headingFont;
    if (["left", "center", "right"].includes(raw?.headingAlign)) look.headingAlign = raw.headingAlign;
    if (raw?.showPictures === false) look.showPictures = false;
    return look;
}

export const lookPicture = (look: ProductLook | undefined, role: LookRole) =>
    look?.pictures?.items?.find((item) => item.role === role && item.file);

/** "#rrggbb" as the "H S% L%" form the theme's colour variables use. */
export function toHsl(hex: string): string {
    let h = hex.replace("#", "");
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const l = (max + min) / 2;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    let hue = 0;
    if (d) hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return `${Math.round((hue * 60 + 360) % 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

export const isDarkColour = (hex?: string) => {
    if (!hex || !COLOUR.test(hex)) return false;
    return Number(toHsl(hex).split(" ")[2].replace("%", "")) < 45;
};

/**
 * The look as it will be shown. An album with no background of its own is staged on its cover, darkened, the way the
 * album pages often are; on a light theme its words are then made light so they can be read.
 */
export function lookFor(product: {
    kind?: string;
    details?: Record<string, any>;
    cover?: string;
    themeBackground?: string;
    // The theme's heading font class ("font-alegreya"), which an album's title takes on.
    themeHeadingFont?: string;
}): { look: ProductLook; background?: string } {
    const look: ProductLook = { ...((product.details?.look as ProductLook) ?? {}) };
    let background = lookPicture(look, "background")?.file;
    const lettering = product.themeHeadingFont?.replace(/^font-/, "");
    if (product.kind === "album" && !look.headingFont && LOOK_FONTS.some((f) => f.value === lettering)) {
        look.headingFont = lettering;
    }
    if (product.kind === "album" && !background && !look.bgColor && product.cover) {
        background = product.cover;
        if (look.overlay === undefined) look.overlay = 80;
        if (!isDarkColour(product.themeBackground)) {
            look.textColor ??= "#ece8e0";
            look.bgColor = "#0d0d0d";
            look.panelColor ??= "#000000b3";
        }
    }
    return { look, background };
}

/** Whether there is anything to apply. */
export const hasLook = ({ look, background }: { look: ProductLook; background?: string }) =>
    !!background || Object.keys(look).some((key) => key !== "pictures" && key !== "showPictures");

const address = (url: string) => url.replace(/["\\\n]/g, encodeURIComponent);

/** Background and colours for the element that holds the product. */
export function lookStyle(shown: { look: ProductLook; background?: string }): CSSProperties {
    const { look, background } = shown;
    const style: Record<string, string> = {};
    if (look.bgColor) {
        style.backgroundColor = look.bgColor;
        style["--background"] = toHsl(look.bgColor);
    }
    if (background) {
        const dark = (look.overlay ?? 60) / 100;
        style.backgroundImage = `linear-gradient(rgba(0,0,0,${dark}),rgba(0,0,0,${dark})),url("${address(background)}")`;
        style.backgroundSize = "cover";
        style.backgroundPosition = "center";
    }
    if (look.textColor) {
        const hsl = toHsl(look.textColor);
        style.color = look.textColor;
        style["--foreground"] = hsl;
        style["--card-foreground"] = hsl;
        style["--muted-foreground"] = hsl;
    }
    if (look.panelColor) style["--wp-panel"] = look.panelColor;
    return style as CSSProperties;
}

/** Heading lettering, as rules under `.isle-look`. Built only from checked values. */
export function lookCss({ look, background }: { look: ProductLook; background?: string }): string {
    const clean = cleanLookValues(look);
    const heads = ".isle-look h1,.isle-look h2,.isle-look h3,.isle-look .wp-title";
    const rules: string[] = [];
    // A page's blocks paint the theme's background: let the product's own show through them.
    if (background || clean.bgColor) rules.push(".isle-look section{background-color:transparent!important}");
    const head: string[] = [];
    if (clean.headingFont) head.push(`font-family:var(--font-${clean.headingFont}),serif!important`);
    if (clean.headingColor) head.push(`color:${clean.headingColor}!important`);
    if (head.length) rules.push(`${heads}{${head.join(";")}}`);
    const title: string[] = [];
    if (clean.headingSize) {
        const px = clean.headingSize;
        title.push(`font-size:clamp(${Math.round(Math.max(24, px * 0.55))}px,${+(px / 9.8).toFixed(2)}vw,${px}px)!important`, "line-height:1.15");
    }
    if (clean.headingAlign) title.push(`text-align:${clean.headingAlign}`);
    if (clean.headingPanel) title.push(`background:${clean.headingPanel}`, "padding:.25em .6em", "border-radius:6px");
    if (title.length) rules.push(`.isle-look .isle-title{${title.join(";")}}`);
    return rules.join("\n");
}
