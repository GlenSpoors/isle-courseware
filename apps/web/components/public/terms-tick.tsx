"use client";

import { useCallback, useEffect, useState } from "react";
import type { TermsState } from "@/lib/terms";

/**
 * Whether the owner asks for the terms to be accepted, and the words beside the box. `again` refetches. `terms` is null
 * until the answer arrives.
 */
export function useTerms(backend: string, who?: string) {
    const [terms, setTerms] = useState<TermsState | null>(null);
    const [failed, setFailed] = useState(false);
    const again = useCallback(async () => {
        try {
            const r = await fetch(`${backend}/api/terms`, {
                credentials: "same-origin",
                cache: "no-store",
            });
            if (!r.ok) throw new Error();
            setTerms(await r.json());
            setFailed(false);
        } catch {
            setFailed(true);
        }
    }, [backend]);
    useEffect(() => {
        void again();
    }, [again, who]);
    return { terms, failed, again, setTerms };
}

/** The tick box, with both pages to read beside it (in a new tab, so nothing typed is lost). */
export function TermsTick({
    wording,
    ticked,
    onChange,
}: {
    wording: string;
    ticked: boolean;
    onChange: (ticked: boolean) => void;
}) {
    return (
        <div className="space-y-1 text-sm" data-testid="terms-tick">
            <label className="flex cursor-pointer items-start gap-2">
                <input
                    type="checkbox"
                    className="mt-0.5 h-5 w-5 shrink-0 accent-black dark:accent-white"
                    checked={ticked}
                    onChange={(e) => onChange(e.target.checked)}
                />
                <span>{wording}</span>
            </label>
            <p className="pl-7">
                <a
                    className="inline-block py-1 underline"
                    href="/p/terms"
                    target="_blank"
                    rel="noopener"
                >
                    Terms of Use
                </a>
                {" · "}
                <a
                    className="inline-block py-1 underline"
                    href="/p/privacy"
                    target="_blank"
                    rel="noopener"
                >
                    Privacy Policy
                </a>
            </p>
        </div>
    );
}
