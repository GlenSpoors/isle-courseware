import type { ThemeStyle } from "@courselit/page-models";

const HALF: Record<string, string> = {
    "py-64": "py-32", "py-56": "py-28", "py-48": "py-24", "py-40": "py-20", "py-32": "py-16", "py-24": "py-12",
    "py-20": "py-10", "py-16": "py-8", "py-12": "py-6", "py-10": "py-5", "py-8": "py-4", "py-6": "py-3", "py-4": "py-2",
};

/** The theme with its sections' top and bottom padding halved (list pages sit closer to the header). */
export function withHalfPadding(theme: ThemeStyle): ThemeStyle {
    const copy: ThemeStyle = JSON.parse(JSON.stringify(theme));
    const now = copy.structure?.section?.padding?.y as string | undefined;
    if (now && copy.structure?.section?.padding) {
        (copy.structure.section.padding as any).y = HALF[now] ?? now;
    }
    return copy;
}
