"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { LessonStyle } from "@courselit/common-models";
import { LESSON_WIDTHS } from "@ui-lib/lesson-style";

const FONTS = [
    { label: "Default", value: "" },
    { label: "Sans-serif", value: "system-ui, -apple-system, 'Segoe UI', sans-serif" },
    { label: "Serif", value: "Georgia, 'Times New Roman', serif" },
    { label: "Monospace", value: "ui-monospace, Menlo, Consolas, monospace" },
];

interface Props {
    style?: LessonStyle;
    onChange: (style: LessonStyle) => void;
    // Media (an album, a book…) has items, not lessons.
    media?: boolean;
}

const number = (value: string): number | undefined =>
    value === "" || Number.isNaN(Number(value)) ? undefined : Number(value);

/**
 * How this lesson is laid out: width of the reading column, white space round it
 * and the text size. Empty means "use the default".
 */
export function LessonStylePanel({ style: styleProp, onChange, media }: Props) {
    // The API returns null for a lesson with no style yet.
    const style: LessonStyle = styleProp ?? {};
    const set = (updates: Partial<LessonStyle>) => {
        const next: Record<string, unknown> = { ...style, ...updates };
        for (const key of Object.keys(next)) {
            if (next[key] === undefined || next[key] === "") delete next[key];
        }
        onChange(next as LessonStyle);
    };

    const numberField = (
        label: string,
        key: Exclude<keyof LessonStyle, "width" | "fontFamily">,
        placeholder: string,
        step = 1,
    ) => (
        <div className="space-y-1">
            <Label htmlFor={`style-${key}`}>{label}</Label>
            <Input
                id={`style-${key}`}
                type="number"
                min={0}
                step={step}
                className="w-28"
                placeholder={placeholder}
                value={(style[key] as number | undefined) ?? ""}
                onChange={(e) =>
                    set({ [key]: number(e.target.value) } as Partial<LessonStyle>)
                }
            />
        </div>
    );

    return (
        <section className="space-y-4" data-testid="lesson-style-panel">
            <div className="flex items-start justify-between">
                <div>
                    <h2 className="font-semibold">{media ? "Item layout and style" : "Lesson layout and style"}</h2>
                    <p className="text-sm text-muted-foreground">
                        {media
                            ? "Width, margins and text for every item. Leave a box empty to keep the default."
                            : "Width, margins and text for every lesson and session in this course. Leave a box empty to keep the default."}
                    </p>
                </div>
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onChange({})}
                >
                    Reset
                </Button>
            </div>
            <div className="space-y-2">
                <Label>Page width</Label>
                <div className="flex flex-wrap gap-2">
                    {(
                        Object.keys(LESSON_WIDTHS) as Array<
                            keyof typeof LESSON_WIDTHS
                        >
                    ).map((key) => (
                        <Button
                            key={key}
                            type="button"
                            size="sm"
                            variant={style.width === key ? "default" : "outline"}
                            onClick={() =>
                                set({ width: style.width === key ? undefined : key })
                            }
                        >
                            {LESSON_WIDTHS[key].label}
                        </Button>
                    ))}
                </div>
            </div>
            <div className="flex flex-wrap gap-4">
                {numberField("Side margins (px)", "paddingX", "16")}
                {numberField("Space above (px)", "paddingTop", "16")}
                {numberField("Space below (px)", "paddingBottom", "100")}
            </div>
            <div className="flex flex-wrap items-end gap-4">
                <div className="space-y-1">
                    <Label htmlFor="style-font">Font</Label>
                    <select
                        id="style-font"
                        className="h-9 rounded-md border bg-background px-2 text-sm"
                        value={style.fontFamily ?? ""}
                        onChange={(e) => set({ fontFamily: e.target.value })}
                    >
                        {FONTS.map((font) => (
                            <option key={font.label} value={font.value}>
                                {font.label}
                            </option>
                        ))}
                    </select>
                </div>
                {numberField("Text size (px)", "fontSize", "16")}
                {numberField("Line spacing", "lineHeight", "1.6", 0.1)}
            </div>
        </section>
    );
}
