"use client";

import { FormEvent, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@components/ui/card";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";

type State = { password: boolean; twoStep: boolean; refused: string; resets: { at: string; byName: string; reason: string }[] };

/** A person's page: help for someone locked out (app/api/account/reset). */
export default function SignInHelp({ userId }: { userId: string }) {
    const [s, setS] = useState<State | null>(null);
    const [reason, setReason] = useState("");
    const [msg, setMsg] = useState("");
    const load = () =>
        fetch(`/api/account/reset?user=${encodeURIComponent(userId)}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((j) => j && setS(j))
            .catch(() => {});
    useEffect(() => {
        void load();
    }, [userId]);
    const reset = async (e: FormEvent) => {
        e.preventDefault();
        if (!window.confirm("Take off their password and two-step sign-in, and sign them out everywhere (within five minutes)? They are emailed.")) return;
        const r = await fetch("/api/account/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user: userId, reason }) }).catch(() => null);
        const j = await r?.json().catch(() => ({}));
        setMsg(r?.ok ? "Done. They can sign in with an emailed code now." : j?.message || "That did not work.");
        if (r?.ok) {
            setReason("");
            await load();
        }
    };
    if (!s) return null;
    return (
        <Card data-testid="sign-in-help">
            <CardHeader>
                <CardTitle>Signing in</CardTitle>
                <CardDescription>
                    Password: {s.password ? "set" : "none"}. Two-step sign-in: {s.twoStep ? "on" : "off"}. An emailed code always works for the first step.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
                {s.refused ? (
                    <p className="text-muted-foreground">{s.refused}</p>
                ) : (
                    (s.password || s.twoStep) && (
                        <form className="space-y-2" onSubmit={reset}>
                            <p>
                                Locked out (lost phone and backup codes)? Check first that it is really them, for example by phone. This takes off their password
                                and two-step sign-in, and signs them out everywhere, within five minutes.
                            </p>
                            <div className="flex flex-wrap gap-2">
                                <Input className="max-w-md" aria-label="How you checked it is them" placeholder="How you checked it is them (kept here)" required maxLength={600} value={reason} onChange={(e) => setReason(e.target.value)} />
                                <Button type="submit" variant="outline">
                                    Reset their sign-in
                                </Button>
                            </div>
                        </form>
                    )
                )}
                <p role="status">{msg}</p>
                {s.resets.map((x) => (
                    <p key={x.at} className="text-muted-foreground">
                        Reset {new Date(x.at).toLocaleString()} by {x.byName}: {x.reason}
                    </p>
                ))}
            </CardContent>
        </Card>
    );
}
