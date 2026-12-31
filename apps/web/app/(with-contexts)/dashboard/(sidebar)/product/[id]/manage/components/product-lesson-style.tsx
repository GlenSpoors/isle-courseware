"use client";

import { useEffect, useRef, useState } from "react";
import { Separator } from "@/components/ui/separator";
import { isMedia } from "@/lib/product-kinds";
import { LessonStylePanel } from "@components/admin/products/lesson-style-panel";
import type { LessonStyle } from "@courselit/common-models";
import { useToast } from "@courselit/components-library";
import { TOAST_TITLE_ERROR } from "@ui-config/strings";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";

const MUTATION = `
    mutation UpdateLessonStyle($courseId: String!, $lessonStyle: String) {
        updateCourse(courseData: { id: $courseId, lessonStyle: $lessonStyle }) {
            courseId
        }
    }
`;

/**
 * The look of every lesson in the course: width, margins and text. Saved as it changes.
 */
export default function ProductLessonStyle({ product }: { product: any }) {
    const fetch = useGraphQLFetch();
    const { toast } = useToast();
    const [style, setStyle] = useState<LessonStyle>(product?.lessonStyle ?? {});
    const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(
        () => () => {
            if (timer.current) clearTimeout(timer.current);
        },
        [],
    );

    const change = (next: LessonStyle) => {
        setStyle(next);
        setState("idle");
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(async () => {
            setState("saving");
            try {
                await fetch
                    .setPayload({
                        query: MUTATION,
                        variables: {
                            courseId: product.courseId,
                            lessonStyle: JSON.stringify(next),
                        },
                    })
                    .build()
                    .exec();
                setState("saved");
            } catch (err: any) {
                setState("idle");
                toast({
                    title: TOAST_TITLE_ERROR,
                    description: err.message,
                    variant: "destructive",
                });
            }
        }, 800);
    };

    return (
        <div className="space-y-4">
            <LessonStylePanel style={style} onChange={change} media={isMedia(product)} />
            <p className="text-xs text-muted-foreground">
                {state === "saving" && "Saving…"}
                {state === "saved" && "Saved"}
            </p>
            <Separator />
        </div>
    );
}
