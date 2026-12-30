"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@courselit/components-library";
import { TOAST_TITLE_ERROR, TOAST_TITLE_SUCCESS } from "@ui-config/strings";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import type { ProductDetails } from "@/lib/product-details";

const MUTATION_UPDATE_DETAILS = `
    mutation UpdateDetails($courseId: String!, $details: String!) {
        updateCourse(courseData: { id: $courseId, details: $details }) {
            courseId
            details
        }
    }
`;

/**
 * A public calendar of this product's live sessions: a link anyone can subscribe to in Google, Apple or
 * Outlook calendar without signing in. Off unless chosen; it carries titles and times only.
 */
export default function ProductPublicCalendar({ product }: { product: any }) {
    const { toast } = useToast();
    const fetch = useGraphQLFetch();
    const [on, setOn] = useState<boolean>(
        (product?.details as ProductDetails)?.publicCalendar === true,
    );
    const [loading, setLoading] = useState(false);
    const listed =
        product?.published &&
        String(product?.privacy ?? "").toLowerCase() === "public";
    const link =
        typeof window !== "undefined"
            ? `${window.location.origin}/api/course-calendar/${product.courseId}.ics`
            : "";

    const change = async (next: boolean) => {
        const before = on;
        setOn(next);
        try {
            setLoading(true);
            const details = { ...((product?.details as object) ?? {}), publicCalendar: next };
            await fetch
                .setPayload({
                    query: MUTATION_UPDATE_DETAILS,
                    variables: {
                        courseId: product.courseId,
                        details: JSON.stringify(details),
                    },
                })
                .build()
                .exec();
            toast({
                title: TOAST_TITLE_SUCCESS,
                description: next
                    ? "The public calendar is on."
                    : "The public calendar is off.",
            });
        } catch (err: any) {
            setOn(before);
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="space-y-3">
            <Separator />
            <h2 className="text-xl font-semibold">Public calendar</h2>
            <label className="flex items-start gap-2 text-sm">
                <input
                    type="checkbox"
                    className="mt-1"
                    checked={on}
                    disabled={loading}
                    onChange={(event) => change(event.target.checked)}
                />
                <span>
                    <strong>Offer a public calendar of the live sessions.</strong>{" "}
                    Anyone can subscribe to the dates and times in their own calendar
                    app, without signing in. It never includes join links, notes or
                    people. Off by default.
                </span>
            </label>
            {on && (
                <div className="space-y-1 text-sm">
                    <p className="break-all rounded border p-2 font-mono">{link}</p>
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            className="border-black bg-white text-black hover:bg-neutral-200 hover:text-black"
                            onClick={() => navigator.clipboard?.writeText(link)}
                        >
                            Copy link
                        </Button>
                        {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                    </div>
                    {!listed && (
                        <p className="text-muted-foreground">
                            The link only works while this product is published and listed
                            publicly.
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}
