import type { CSSProperties } from "react";
import type { LessonStyle } from "@courselit/common-models";

export const LESSON_WIDTHS: Record<
    NonNullable<LessonStyle["width"]>,
    { label: string; maxWidth: string }
> = {
    narrow: { label: "Narrow", maxWidth: "36rem" },
    standard: { label: "Standard", maxWidth: "48rem" },
    wide: { label: "Wide", maxWidth: "64rem" },
    full: { label: "Full width", maxWidth: "100%" },
};

/**
 * Inline style for the page column of a lesson. Only what the author set is
 * emitted, so everything else keeps the default look.
 */
export function lessonColumnStyle(style?: LessonStyle | null): CSSProperties {
    if (!style) return {};
    const css: CSSProperties = {};
    if (style.width && LESSON_WIDTHS[style.width]) {
        css.maxWidth = LESSON_WIDTHS[style.width].maxWidth;
    }
    if (typeof style.paddingX === "number") {
        css.paddingLeft = style.paddingX;
        css.paddingRight = style.paddingX;
    }
    if (typeof style.paddingTop === "number") css.paddingTop = style.paddingTop;
    if (typeof style.paddingBottom === "number") {
        css.paddingBottom = style.paddingBottom;
    }
    // Picked up by the [data-lesson-text] rules in globals.css.
    const vars = css as Record<string, string | number>;
    if (style.fontSize) vars["--lesson-font-size"] = `${style.fontSize}px`;
    if (style.lineHeight) vars["--lesson-line-height"] = style.lineHeight;
    if (style.fontFamily) vars["--lesson-font-family"] = style.fontFamily;
    return css;
}

/** data- attributes that switch on the text rules for the values that are set. */
export function lessonTextAttributes(
    style?: LessonStyle | null,
): Record<string, string> {
    const attrs: Record<string, string> = {};
    if (style?.fontSize) attrs["data-lesson-font-size"] = "";
    if (style?.lineHeight) attrs["data-lesson-line-height"] = "";
    if (style?.fontFamily) attrs["data-lesson-font-family"] = "";
    return attrs;
}
