"use client";

import { FormEvent, useEffect, useRef, useState } from "react";

// The second step of signing in (auth.ts, two-step sign-in): a code from the person's authenticator app, or one of their
// backup codes. Shown by the login forms when the first step answers { twoFactorRedirect: true }.
export default function TwoStepPrompt({
    keep = true,
    onDone,
    onCancel,
    className = "",
}: {
    keep?: boolean;
    onDone: () => void | Promise<void>;
    onCancel?: () => void;
    className?: string;
}) {
    const [code, setCode] = useState("");
    const [backup, setBackup] = useState(false);
    const [trust, setTrust] = useState(false);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const input = useRef<HTMLInputElement>(null);

    useEffect(() => {
        input.current?.focus();
    }, [backup]);

    const send = async (e: FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
            const response = await fetch(
                backup
                    ? "/api/auth/two-factor/verify-backup-code"
                    : "/api/auth/two-factor/verify-totp",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "x-keep-signed-in": keep ? "yes" : "no",
                    },
                    body: JSON.stringify({
                        code: code.replace(/\s+/g, ""),
                        trustDevice: trust,
                    }),
                },
            );
            const body = await response.json().catch(() => ({}));
            if (!response.ok) {
                setError(
                    response.status === 401 && /cookie/i.test(body?.message || "")
                        ? "That took too long: start signing in again."
                        : body?.message || "That code did not work. Try again.",
                );
                return;
            }
            await onDone();
        } catch {
            setError("Could not check the code. Check your connection and try again.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <form
            onSubmit={send}
            className={`flex flex-col gap-3 w-full lg:w-[360px] mx-auto ${className}`}
            data-testid="two-step"
            data-no-guard
        >
            <p className="font-semibold">Two-step sign-in</p>
            <p className="text-sm">
                {backup
                    ? "Type one of your backup codes. Each one works once."
                    : "Open your authenticator app and type the six-digit code it shows for this site."}
            </p>
            <input
                ref={input}
                className="border rounded px-3 py-2 tracking-widest"
                inputMode={backup ? "text" : "numeric"}
                autoComplete="one-time-code"
                aria-label={backup ? "Backup code" : "Code from your app"}
                placeholder={backup ? "Backup code" : "123456"}
                maxLength={backup ? 24 : 8}
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
            />
            <label className="flex items-center gap-2 text-sm">
                <input
                    type="checkbox"
                    checked={trust}
                    onChange={(e) => setTrust(e.target.checked)}
                />
                Don&apos;t ask on this device for 30 days
            </label>
            {error && (
                <p className="text-sm text-red-700" role="alert">
                    {error}
                </p>
            )}
            <button
                type="submit"
                className="rounded bg-black text-white px-4 py-2 disabled:opacity-60"
                disabled={busy}
            >
                {busy ? "Checking…" : "Sign in"}
            </button>
            <button
                type="button"
                className="text-sm underline"
                onClick={() => {
                    setBackup(!backup);
                    setCode("");
                    setError("");
                }}
            >
                {backup
                    ? "Use the code from my app instead"
                    : "Lost your phone? Use a backup code"}
            </button>
            {onCancel && (
                <button
                    type="button"
                    className="text-sm underline"
                    onClick={onCancel}
                >
                    Start again
                </button>
            )}
        </form>
    );
}
