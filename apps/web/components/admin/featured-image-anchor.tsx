"use client";

import { useEffect, useState } from "react";
import { useToast } from "@courselit/components-library";
import { TOAST_TITLE_ERROR } from "@ui-config/strings";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";

const MUTATION_UPDATE_ANCHOR = `
    mutation UpdateFeaturedImageAnchor($courseId: String!, $anchor: Int) {
        updateCourse(courseData: {
            id: $courseId
            featuredImageAnchor: $anchor
        }) {
            courseId
        }
    }
`;

// 0 = top of the picture … 100 = bottom, in 10% steps.
const ANCHORS = Array.from({ length: 11 }, (_, i) => i * 10);

interface FeaturedImageAnchorProps {
    courseId: string;
    /** Address of the picture to preview. Nothing shows without one. */
    file?: string;
    title?: string;
    initialAnchor?: number;
    disabled?: boolean;
}

/** Square preview of the product's picture with buttons to choose which part (top … bottom) shows. */
export default function FeaturedImageAnchor({
    courseId,
    file,
    title,
    initialAnchor,
    disabled,
}: FeaturedImageAnchorProps) {
    const { toast } = useToast();
    const fetch = useGraphQLFetch();
    const [saving, setSaving] = useState(false);
    const [anchor, setAnchor] = useState<number>(
        typeof initialAnchor === "number" ? initialAnchor : 50,
    );

    useEffect(() => {
        if (typeof initialAnchor === "number") setAnchor(initialAnchor);
    }, [initialAnchor]);

    if (!file || !courseId) return null;

    const save = async (value: number) => {
        const previous = anchor;
        setAnchor(value);
        try {
            setSaving(true);
            await fetch
                .setPayload({
                    query: MUTATION_UPDATE_ANCHOR,
                    variables: { courseId, anchor: value },
                })
                .build()
                .exec();
        } catch (err: any) {
            setAnchor(previous);
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-2">
            <p className="text-sm font-medium">Square view: which part shows</p>
            <div className="w-40 aspect-square overflow-hidden rounded border bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                    src={file}
                    alt={title || ""}
                    className="h-full w-full object-cover"
                    style={{ objectPosition: `50% ${anchor}%` }}
                />
            </div>
            <div
                className="flex flex-wrap gap-1"
                role="group"
                aria-label="Anchor the picture from top to bottom"
            >
                {ANCHORS.map((value) => (
                    <button
                        key={value}
                        type="button"
                        aria-pressed={anchor === value}
                        disabled={saving || disabled}
                        className={`min-h-6 rounded-md border border-black px-2 py-0.5 text-xs ${anchor === value ? "bg-black text-white" : "bg-white text-black hover:bg-neutral-200"}`}
                        onClick={() => void save(value)}
                    >
                        {value === 0
                            ? "Top"
                            : value === 100
                              ? "Bottom"
                              : `${value}%`}
                    </button>
                ))}
            </div>
        </div>
    );
}
