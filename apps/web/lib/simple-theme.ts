import type { ThemeStyle } from "@courselit/page-models";

/**
 * A theme described the way a designer thinks about it: a handful of colours for
 * light and dark, and a heading font and a body font. The full CourseLit theme (about
 * forty colours and a font for every kind of text) is worked out from it.
 */
export interface SimpleColors {
    background: string;
    text: string;
    // Cards and panels.
    surface: string;
    // Quiet text.
    muted: string;
    // Links, buttons, highlights.
    accent: string;
    border: string;
    // The menu bar / side bar.
    headerBg: string;
    headerText: string;
}

export interface SimpleTheme {
    light: SimpleColors;
    dark: SimpleColors;
    // Tailwind font classes such as "font-montserrat" (the ones Isle Courseware loads).
    headingFont: string;
    bodyFont: string;
    // Gaps between sections, titles and content: 1 = usual, smaller = tighter.
    spacing?: number;
    // Where this brand's own website is (shown as a "Back to …" bar on its shop pages), its name and its logo.
    brandUrl?: string;
    brandLabel?: string;
    brandLogo?: string;
}

export const SPACING_CHOICES: { value: number; label: string }[] = [
    { value: 1, label: "Usual" },
    { value: 0.75, label: "Snug" },
    { value: 0.55, label: "Tight" },
    { value: 0.4, label: "Very tight" },
];

const HEX = /^#([0-9a-f]{6})$/i;
const rgb = (hex: string): [number, number, number] => {
    const m = HEX.exec(hex);
    if (!m) return [0, 0, 0];
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toHex = (c: number[]) =>
    "#" +
    c
        .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
        .join("");

/** `amount` of b mixed into a (0 = a, 1 = b). */
export const mix = (a: string, b: string, amount: number) => {
    const x = rgb(a);
    const y = rgb(b);
    return toHex(x.map((v, i) => v + (y[i] - v) * amount));
};

const luminance = (hex: string) => {
    const [r, g, b] = rgb(hex).map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** White where it reads well enough on this colour (contrast 4.5 to 1), otherwise black. */
export const readableOn = (hex: string) =>
    1.05 / (luminance(hex) + 0.05) >= 4.5 ? "#ffffff" : "#000000";

export const isHex = (value: unknown): value is string =>
    typeof value === "string" && HEX.test(value);

function colorsFrom(c: SimpleColors, base: any) {
    const subtle = mix(c.background, c.text, 0.07);
    return {
        ...base,
        background: c.background,
        foreground: c.text,
        card: c.surface,
        cardForeground: c.text,
        popover: c.surface,
        popoverForeground: c.text,
        primary: c.accent,
        primaryForeground: readableOn(c.accent),
        secondary: subtle,
        secondaryForeground: c.text,
        muted: subtle,
        mutedForeground: c.muted,
        accent: subtle,
        accentForeground: c.text,
        border: c.border,
        input: c.border,
        ring: c.accent,
        sidebar: c.headerBg,
        sidebarForeground: c.headerText,
        sidebarPrimary: c.accent,
        sidebarPrimaryForeground: readableOn(c.accent),
        sidebarAccent: mix(c.headerBg, c.headerText, 0.12),
        sidebarAccentForeground: c.headerText,
        sidebarBorder: mix(c.headerBg, c.headerText, 0.2),
        sidebarRing: c.accent,
    };
}

const HEADING_KEYS = [
    "preheader",
    "header1",
    "header2",
    "header3",
    "header4",
    "subheader1",
    "subheader2",
];
const BODY_KEYS = ["text1", "text2", "link", "button", "input", "caption"];

/** Applies a simple description on top of a full theme, keeping everything it does not mention. */
export function applySimpleTheme(base: ThemeStyle, simple: SimpleTheme): ThemeStyle {
    const next: ThemeStyle = JSON.parse(JSON.stringify(base));
    next.colors = {
        light: colorsFrom(simple.light, next.colors.light),
        dark: colorsFrom(simple.dark, next.colors.dark),
    };
    for (const key of HEADING_KEYS) {
        if ((next.typography as any)[key]) {
            (next.typography as any)[key].fontFamily = simple.headingFont;
        }
    }
    for (const key of BODY_KEYS) {
        if ((next.typography as any)[key]) {
            (next.typography as any)[key].fontFamily = simple.bodyFont;
        }
    }
    next.structure = next.structure ?? ({} as any);
    const section: any = { ...((next.structure as any).section ?? {}) };
    if (typeof simple.spacing === "number") section.spacing = simple.spacing;
    for (const key of ["brandUrl", "brandLabel", "brandLogo"] as const) {
        if (typeof simple[key] === "string") section[key] = simple[key]!.trim();
    }
    (next.structure as any).section = section;
    return next;
}

/** The simple description of an existing theme, for editing it. */
export function simpleFromTheme(theme: ThemeStyle): SimpleTheme {
    const pick = (c: any): SimpleColors => ({
        background: c.background,
        text: c.foreground,
        surface: c.card,
        muted: c.mutedForeground,
        accent: c.primary,
        border: c.border,
        headerBg: c.sidebar,
        headerText: c.sidebarForeground,
    });
    return {
        light: pick(theme.colors.light),
        dark: pick(theme.colors.dark),
        headingFont: (theme.typography as any).header1?.fontFamily ?? "",
        bodyFont: (theme.typography as any).text1?.fontFamily ?? "",
        spacing: (theme.structure as any)?.section?.spacing ?? 1,
        brandUrl: (theme.structure as any)?.section?.brandUrl ?? "",
        brandLabel: (theme.structure as any)?.section?.brandLabel ?? "",
        brandLogo: (theme.structure as any)?.section?.brandLogo ?? "",
    };
}

/** Checks a description from outside before it is used. Returns an error message or null. */
export function checkSimpleTheme(value: any): string | null {
    for (const mode of ["light", "dark"]) {
        for (const key of [
            "background",
            "text",
            "surface",
            "muted",
            "accent",
            "border",
            "headerBg",
            "headerText",
        ]) {
            if (!isHex(value?.[mode]?.[key])) {
                return `The ${mode} colour "${key}" must be a colour like #1f1f1f.`;
            }
        }
    }
    if (
        value?.spacing !== undefined &&
        !(typeof value.spacing === "number" && value.spacing >= 0.3 && value.spacing <= 1.5)
    ) {
        return "Spacing must be a number between 0.3 and 1.5.";
    }
    for (const key of ["brandUrl", "brandLogo"]) {
        const v = value?.[key];
        if (v !== undefined && v !== "" && !/^(https?:\/\/|\/)[^\s"'<>]*$/i.test(String(v))) {
            return `The brand ${key === "brandUrl" ? "website address" : "logo address"} must start with https:// (or /).`;
        }
    }
    if (value?.brandLabel !== undefined && String(value.brandLabel).length > 80) {
        return "The brand name is too long.";
    }
    for (const key of ["headingFont", "bodyFont"]) {
        if (!/^font-[a-z0-9-]+$/.test(value?.[key] ?? "")) {
            return `Choose a ${key === "headingFont" ? "heading" : "body"} font.`;
        }
    }
    return null;
}
