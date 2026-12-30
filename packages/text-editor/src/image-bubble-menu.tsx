import React from "react";
import type { Editor } from "@tiptap/core";
import {
    AlignCenter,
    AlignLeft,
    AlignRight,
    Crop,
    Maximize2,
    Rows3,
    Trash2,
} from "lucide-react";
import { InlineButton, TipTapBubbleMenu } from "./bubble-menu";

export type ImageAlign = "left" | "center" | "right" | "full";

const OPTIONS: {
    value: ImageAlign | null;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
}[] = [
    {
        value: "left",
        label: "Picture on the left, text wraps round it",
        icon: AlignLeft,
    },
    { value: "center", label: "Picture in the centre", icon: AlignCenter },
    {
        value: "right",
        label: "Picture on the right, text wraps round it",
        icon: AlignRight,
    },
    { value: "full", label: "Picture at full width", icon: Maximize2 },
    {
        value: null,
        label: "Picture in the line of text (default)",
        icon: Rows3,
    },
];

/**
 * Appears over a selected picture so its place in the text can be chosen.
 * Drag the edges of the picture to change its size.
 */
const ImageBubbleMenu = ({
    editor,
    onCrop,
}: {
    editor: Editor;
    onCrop: () => void;
}) => {
    const current = (editor.getAttributes("image")?.align ?? null) as ImageAlign | null;

    return (
        <TipTapBubbleMenu
            editor={editor}
            pluginKey="imageBubbleMenu"
            shouldShow={({ editor: e }) => e.isActive("image")}
            className="bubble-menu rounded-md border border-border bg-background p-2 shadow-xl flex items-center gap-1"
        >
            {OPTIONS.map(({ value, label, icon }) => (
                <InlineButton
                    key={label}
                    icon={icon}
                    label={label}
                    active={current === value}
                    onClick={() =>
                        editor
                            .chain()
                            .focus()
                            .updateAttributes(
                                "image",
                                value === "full"
                                    ? // Full width sizes itself: drop any dragged size.
                                      { align: value, width: null, height: null }
                                    : { align: value },
                            )
                            .run()
                    }
                />
            ))}
            <span className="mx-1 h-5 w-px bg-border" aria-hidden />
            <InlineButton
                icon={Crop}
                label="Crop picture"
                onClick={onCrop}
            />
            <InlineButton
                icon={Trash2}
                label="Delete picture"
                onClick={() => editor.chain().focus().deleteSelection().run()}
            />
        </TipTapBubbleMenu>
    );
};

export default ImageBubbleMenu;
