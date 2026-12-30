import type { SimpleTheme } from "./simple-theme";

export interface ThemePreset {
    id: string;
    name: string;
    // The brand name this theme is for (matches a product's Brand), if any.
    brand?: string;
    description: string;
    theme: SimpleTheme;
}

const same = (c: SimpleTheme["light"]): Pick<SimpleTheme, "light" | "dark"> => ({
    light: c,
    dark: c,
});

/** Ready-made themes: colours and fonts, added with one press on the Themes page. Give one a `brand` to have it used for that brand's products. */
export const THEME_PRESETS: ThemePreset[] = [
    {
        id: "night",
        name: "Night",
        description: "A dark theme: ink, parchment text, amber accent.",
        theme: {
            ...same({
                background: "#121418",
                text: "#ebe5d9",
                surface: "#1b1e24",
                muted: "#a39c90",
                accent: "#d9a441",
                border: "#2e323a",
                headerBg: "#0b0c0f",
                headerText: "#ebe5d9",
            }),
            headingFont: "font-merriweather",
            bodyFont: "font-source-sans-3",
            spacing: 0.75,
        },
    },
];
