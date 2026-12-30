"use client";

import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@courselit/components-library";
import { TOAST_TITLE_ERROR } from "@ui-config/strings";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import {
    DEFAULT_LOGO_HEIGHT,
    MAX_LOGO_HEIGHT,
    MIN_LOGO_HEIGHT,
} from "@components/public/base-layout/site-logo";

const MUTATION = `
    mutation ($logoHeight: Int) {
        updateSiteInfo(siteData: { logoHeight: $logoHeight }) {
            settings { logoHeight }
        }
    }
`;

/**
 * How tall the logo is shown in the site header. Saved as you type.
 */
export default function LogoSize({ initial }: { initial?: number }) {
    const fetch = useGraphQLFetch();
    const { toast } = useToast();
    const [height, setHeight] = useState<string>(initial ? String(initial) : "");
    const [state, setState] = useState<"idle" | "saved">("idle");
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(
        () => () => {
            if (timer.current) clearTimeout(timer.current);
        },
        [],
    );

    const change = (value: string) => {
        setHeight(value);
        setState("idle");
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(async () => {
            const number = value === "" ? null : Number(value);
            if (
                number !== null &&
                (Number.isNaN(number) ||
                    number < MIN_LOGO_HEIGHT ||
                    number > MAX_LOGO_HEIGHT)
            ) {
                return;
            }
            try {
                await fetch
                    .setPayload({
                        query: MUTATION,
                        variables: { logoHeight: number },
                    })
                    .build()
                    .exec();
                setState("saved");
            } catch (err: any) {
                toast({
                    title: TOAST_TITLE_ERROR,
                    description: err.message,
                    variant: "destructive",
                });
            }
        }, 800);
    };

    return (
        <div className="mt-4 space-y-2" data-testid="logo-size">
            <p className="text-sm text-muted-foreground">
                Use a PNG or WebP with a transparent background: about 400 × 120
                px for a wide logo, or 256 × 256 px for a square one. It is
                shown at the height below, keeping its proportions.
            </p>
            <Label htmlFor="logo-height">
                Logo height in the site header (pixels, {MIN_LOGO_HEIGHT}–
                {MAX_LOGO_HEIGHT})
            </Label>
            <div className="flex items-center gap-3">
                <Input
                    id="logo-height"
                    type="number"
                    min={MIN_LOGO_HEIGHT}
                    max={MAX_LOGO_HEIGHT}
                    className="w-28"
                    placeholder={String(DEFAULT_LOGO_HEIGHT)}
                    value={height}
                    onChange={(e) => change(e.target.value)}
                />
                <span className="text-xs text-muted-foreground">
                    {state === "saved" && "Saved"}
                </span>
            </div>
        </div>
    );
}
