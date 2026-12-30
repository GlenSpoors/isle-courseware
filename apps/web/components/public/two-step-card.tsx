"use client";

import { FormEvent, useContext, useEffect, useState } from "react";
import { useToast } from "@courselit/components-library";
import { Card, CardContent, CardHeader, CardTitle } from "@components/ui/card";
import { Input } from "@components/ui/input";
import { Button } from "@components/ui/button";
import { SiteInfoContext } from "@components/contexts";
import { TOAST_TITLE_ERROR, TOAST_TITLE_SUCCESS } from "@ui-config/strings";
import { qrDataUrl } from "@/lib/qr-svg";

// The profile page's two-step sign-in (auth.ts): set up an authenticator app, keep ten backup codes, turn it off.
// Turning it on or off and new backup codes need the password, or (without one) a sign-in in the last hour.
const call = async (path: string, body: object) => {
    const response = await fetch("/api/auth/two-factor/" + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(
            /password/i.test(json?.message || "")
                ? "Your password is not right."
                : json?.message || "That did not work. Try again.",
        );
    }
    return json;
};

export default function TwoStepCard() {
    const siteinfo = useContext(SiteInfoContext);
    const [on, setOn] = useState<boolean | null>(null);
    const [hasPassword, setHasPassword] = useState(false);
    const [password, setPassword] = useState("");
    const [setup, setSetup] = useState<{ uri: string; codes: string[] } | null>(null);
    const [codes, setCodes] = useState<string[] | null>(null);
    const [code, setCode] = useState("");
    const [busy, setBusy] = useState(false);
    const { toast } = useToast();

    useEffect(() => {
        if (typeof fetch !== "function") return;
        fetch("/api/auth/get-session", { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : null))
            .then((s) => s?.user && setOn(!!s.user.twoFactorEnabled))
            .catch(() => {});
        fetch("/api/account/password")
            .then((r) => (r.ok ? r.json() : null))
            .then((b) => b && setHasPassword(!!b.hasPassword))
            .catch(() => {});
    }, []);

    const run = async (work: () => Promise<void>) => {
        setBusy(true);
        try {
            await work();
        } catch (err: any) {
            toast({ title: TOAST_TITLE_ERROR, description: err.message, variant: "destructive" });
        } finally {
            setBusy(false);
        }
    };
    const pw = () => (hasPassword ? { password } : {});
    const start = (e: FormEvent) => {
        e.preventDefault();
        void run(async () => {
            const j = await call("enable", { ...pw(), issuer: siteinfo?.title || undefined });
            setSetup({ uri: j.totpURI, codes: j.backupCodes || [] });
            setPassword("");
        });
    };
    const confirm = (e: FormEvent) => {
        e.preventDefault();
        void run(async () => {
            await call("verify-totp", { code: code.replace(/\s+/g, "") });
            setOn(true);
            setCodes(setup?.codes || []);
            setSetup(null);
            setCode("");
            toast({ title: TOAST_TITLE_SUCCESS, description: "Two-step sign-in is on." });
        });
    };
    const newCodes = () =>
        run(async () => {
            const j = await call("generate-backup-codes", pw());
            setCodes(j.backupCodes || []);
            setPassword("");
        });
    const turnOff = () =>
        run(async () => {
            await call("disable", pw());
            setOn(false);
            setCodes(null);
            setPassword("");
            toast({ title: TOAST_TITLE_SUCCESS, description: "Two-step sign-in is off." });
        });
    const save = () => {
        const text = `Backup codes for ${siteinfo?.title || location.host} (${location.host})\nEach works once, instead of the code from your app.\n\n${(codes || []).join("\n")}\n`;
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
        a.download = "backup-codes.txt";
        a.click();
    };

    if (on === null) return null;
    const secret = setup ? new URL(setup.uri).searchParams.get("secret") || "" : "";
    const passwordBox = hasPassword && (
        <Input
            type="password"
            aria-label="Your password"
            placeholder="Your password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
        />
    );

    return (
        <Card className="mt-4" data-testid="two-step-card">
            <CardHeader>
                <CardTitle>Two-step sign-in (optional)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
                {!on && !setup && (
                    <form onSubmit={start} className="flex max-w-sm flex-col gap-3" data-no-guard>
                        <p className="text-sm text-muted-foreground">
                            After your emailed code or password, also ask for a code from an authenticator app on your
                            phone (such as 2FAS, Aegis, Google Authenticator or Microsoft Authenticator). Someone who gets
                            into your email still can’t sign in as you.
                            {hasPassword ? "" : " For safety this works within an hour of signing in."}
                        </p>
                        {passwordBox}
                        <div>
                            <Button type="submit" variant="save" disabled={busy}>
                                Set up two-step sign-in
                            </Button>
                        </div>
                    </form>
                )}
                {setup && (
                    <div className="space-y-3">
                        <ol className="list-decimal pl-5 space-y-3 text-sm">
                            <li>
                                In your authenticator app, add an account and scan this code:
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    src={qrDataUrl(setup.uri)}
                                    alt="QR code to add this site to your authenticator app"
                                    width={180}
                                    height={180}
                                    className="my-2 border"
                                />
                                On this phone? <a className="underline" href={setup.uri}>Open it in your app</a>. No camera?
                                Type this key: <code className="select-all break-all">{secret}</code>
                            </li>
                            <li>
                                Type the six-digit code the app now shows:
                                <form onSubmit={confirm} className="mt-2 flex max-w-xs gap-2" data-no-guard>
                                    <Input
                                        inputMode="numeric"
                                        autoComplete="one-time-code"
                                        aria-label="Code from your app"
                                        maxLength={8}
                                        required
                                        value={code}
                                        onChange={(e) => setCode(e.target.value)}
                                    />
                                    <Button type="submit" variant="save" disabled={busy}>
                                        Turn it on
                                    </Button>
                                </form>
                            </li>
                        </ol>
                        <Button type="button" variant="outline" onClick={() => setSetup(null)}>
                            Not now
                        </Button>
                    </div>
                )}
                {on && (
                    <div className="flex max-w-sm flex-col gap-3">
                        <p className="text-sm">
                            Two-step sign-in is <strong>on</strong>: signing in asks for a code from your app (or a
                            backup code).
                        </p>
                        {passwordBox}
                        <div className="flex flex-wrap gap-2">
                            <Button type="button" variant="outline" disabled={busy} onClick={newCodes}>
                                New backup codes
                            </Button>
                            <Button type="button" variant="destructive" disabled={busy} onClick={turnOff}>
                                Turn it off
                            </Button>
                        </div>
                    </div>
                )}
                {codes && codes.length > 0 && (
                    <div className="rounded border p-3 space-y-2" data-testid="backup-codes">
                        <p className="text-sm font-semibold">
                            Your backup codes. Keep them somewhere safe: each one signs you in once if you lose your
                            phone. Any older ones no longer work.
                        </p>
                        <ul className="grid grid-cols-2 gap-1 font-mono text-sm">
                            {codes.map((c) => (
                                <li key={c}>{c}</li>
                            ))}
                        </ul>
                        <div className="flex flex-wrap gap-2">
                            <Button type="button" variant="outline" onClick={save}>
                                Download them
                            </Button>
                            <Button type="button" variant="outline" onClick={() => navigator.clipboard?.writeText(codes.join("\n"))}>
                                Copy them
                            </Button>
                            <Button type="button" variant="outline" onClick={() => setCodes(null)}>
                                I have saved them
                            </Button>
                        </div>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
