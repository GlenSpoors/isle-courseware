"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AddressContext, ProfileContext } from "@components/contexts";
import { TermsTick, useTerms } from "@components/public/terms-tick";

// Pages that must stay readable, and the two that ask with their own tick box.
const LEFT_OPEN = ["/p/terms", "/p/privacy", "/login", "/logout", "/checkout", "/cart"];

/**
 * After signing in: someone who has not accepted the current Terms is asked to before going on (when the owner has
 * switched that on). The first time, and again whenever the Terms change.
 */
export default function TermsGate() {
    const { profile } = useContext(ProfileContext);
    const address = useContext(AddressContext);
    const path = usePathname() ?? "";
    const { terms, again, setTerms } = useTerms(
        address.backend,
        profile?.userId,
    );
    const [ticked, setTicked] = useState(false);
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState("");
    const box = useRef<HTMLDivElement>(null);

    const asking =
        !!profile?.userId &&
        !!terms?.required &&
        !LEFT_OPEN.some((p) => path === p || path.startsWith(`${p}/`));

    useEffect(() => {
        if (asking) box.current?.focus();
    }, [asking]);

    // Accepted in another tab or at checkout: ask the server again on arriving at a new page.
    useEffect(() => {
        if (terms?.required) void again();
    }, [path]);

    if (!asking) return null;

    const accept = async () => {
        setBusy(true);
        setProblem("");
        try {
            const r = await fetch(`${address.backend}/api/terms`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify({ version: terms!.version }),
            });
            const body = await r.json();
            if (!r.ok) {
                setTicked(false);
                await again();
                throw new Error(body.message);
            }
            setTerms(body);
        } catch (e: any) {
            setProblem(e.message || "That did not work. Please try again.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center overflow-y-auto bg-black/70 p-4">
            <div
                ref={box}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-labelledby="terms-gate-title"
                className="m-auto w-full max-w-md space-y-4 rounded-lg border bg-white p-5 text-black outline-none dark:bg-neutral-900 dark:text-white"
                data-testid="terms-gate"
            >
                <h2 id="terms-gate-title" className="text-xl font-semibold">
                    {terms!.changed
                        ? "The terms have changed"
                        : "Before you continue"}
                </h2>
                <TermsTick
                    wording={terms!.wording}
                    ticked={ticked}
                    onChange={setTicked}
                />
                {problem && (
                    <p role="alert" className="text-sm font-medium">
                        {problem}
                    </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <a className="inline-block py-1 text-sm underline" href="/logout">
                        Sign out instead
                    </a>
                    <button
                        type="button"
                        className="rounded border border-black bg-black px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 dark:border-white dark:bg-white dark:text-black"
                        disabled={!ticked || busy}
                        onClick={accept}
                    >
                        {busy ? "Working..." : "Continue"}
                    </button>
                </div>
            </div>
        </div>
    );
}
