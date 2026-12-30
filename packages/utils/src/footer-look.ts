/**
 * A footer's own look, whatever the theme: a colour behind it, the colour of its words, and perhaps a picture with a shade over it. It
 * comes from the page editor or from another website's menu file, so only checked values are ever used.
 */
export interface FooterLook {
    /** #rrggbb */
    background: string;
    /** #rrggbb */
    text: string;
    /** A picture's https address, drawn over the colour. */
    image?: string;
    /** How dark (or light) the picture is made: 0 to 95 percent of `shadeColor`. */
    shade?: number;
    shadeColor?: string;
}

const hex = (value: unknown): string => {
    const v = String(value ?? "").trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(v)) return v;
    return /^#[0-9a-f]{3}$/.test(v) ? v.replace(/[0-9a-f]/g, "$&$&") : "";
};
const rgb = (colour: string) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));

/** What is understood and safe of a look, or undefined when there is no colour to go by. */
export function cleanFooterLook(value: any): FooterLook | undefined {
    const background = hex(value?.background);
    if (!background) return undefined;
    // Words that could not be read on it are never used: black or white then, whichever is easier.
    const wanted = hex(value?.text);
    const [black, white] = ["#000000", "#ffffff"];
    const best = contrast(background, white) >= contrast(background, black) ? white : black;
    const look: FooterLook = { background, text: wanted && contrast(background, wanted) >= 4.5 ? wanted : best };
    const image = String(value?.image ?? "").trim();
    // Nothing that could end the url("…") it is put in.
    if (/^https?:\/\/[^\s"'()\\<>]{1,600}$/i.test(image)) {
        look.image = image;
        look.shade = Math.max(0, Math.min(95, Math.round(Number(value?.shade)) || 0));
        look.shadeColor = hex(value?.shadeColor) || background;
    }
    return look;
}

function contrast(a: string, b: string): number {
    const light = (colour: string) =>
        rgb(colour)
            .map((v) => v / 255)
            .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
            .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

/** Its style. The theme's colour names are set as well, so that what is drawn inside follows. */
export function footerLookStyle(value: unknown): Record<string, string> | undefined {
    const look = cleanFooterLook(value);
    if (!look) return undefined;
    const hsl = (colour: string) => {
        const [r, g, b] = rgb(colour).map((v) => v / 255);
        const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
        const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
        const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
        return `${Math.round(h * 60)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
    };
    const style: Record<string, string> = {
        backgroundColor: look.background,
        color: look.text,
        "--background": hsl(look.background),
        "--foreground": hsl(look.text),
        "--border": hsl(look.background),
    };
    if (look.image) {
        const shade = `rgba(${rgb(look.shadeColor!).join(", ")}, ${look.shade! / 100})`;
        style.backgroundImage = `linear-gradient(${shade}, ${shade}), url("${look.image}")`;
        style.backgroundSize = "cover";
        style.backgroundPosition = "center";
    }
    return style;
}
