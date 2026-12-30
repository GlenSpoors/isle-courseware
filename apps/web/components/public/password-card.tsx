"use client";

import { FormEvent, useEffect, useState } from "react";
import { useToast } from "@courselit/components-library";
import { Card, CardContent, CardHeader, CardTitle } from "@components/ui/card";
import { Input } from "@components/ui/input";
import { Button } from "@components/ui/button";
import { TOAST_TITLE_ERROR, TOAST_TITLE_SUCCESS } from "@ui-config/strings";

const MIN = 10;

// The profile page's optional password (app/api/account/password).
export default function PasswordCard() {
    const [has, setHas] = useState<boolean | null>(null);
    const [current, setCurrent] = useState("");
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const { toast } = useToast();

    useEffect(() => {
        if (typeof fetch !== "function") return;
        fetch("/api/account/password")
            .then((r) => (r.ok ? r.json() : null))
            .then((body) => body && setHas(!!body.hasPassword))
            .catch(() => {});
    }, []);

    const send = async (method: "POST" | "DELETE", done: string) => {
        setBusy(true);
        try {
            const response = await fetch("/api/account/password", {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ password, currentPassword: current }),
            });
            const body = await response.json();
            if (!response.ok) throw new Error(body.message);
            setHas(!!body.hasPassword);
            setCurrent("");
            setPassword("");
            toast({ title: TOAST_TITLE_SUCCESS, description: done });
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        } finally {
            setBusy(false);
        }
    };

    const save = (e: FormEvent) => {
        e.preventDefault();
        void send("POST", "Password saved.");
    };

    if (has === null) return null;

    return (
        <Card className="mt-4" data-testid="password-card">
            <CardHeader>
                <CardTitle>Password (optional)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">
                    {has
                        ? "You can sign in with your password or with an emailed code."
                        : "You sign in with an emailed code. Add a password if you would rather type that."}
                </p>
                <form onSubmit={save} className="flex max-w-sm flex-col gap-3" data-no-guard>
                    {has && (
                        <Input
                            type="password"
                            aria-label="Current password"
                            placeholder="Current password"
                            autoComplete="current-password"
                            value={current}
                            onChange={(e) => setCurrent(e.target.value)}
                        />
                    )}
                    <Input
                        type="password"
                        aria-label="New password"
                        placeholder={`New password (at least ${MIN} characters)`}
                        autoComplete="new-password"
                        minLength={MIN}
                        maxLength={128}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                    />
                    <div className="flex gap-2">
                        <Button type="submit" variant="save" disabled={busy}>
                            {has ? "Change password" : "Save password"}
                        </Button>
                        {has && (
                            <Button
                                type="button"
                                variant="destructive"
                                disabled={busy}
                                onClick={() =>
                                    send(
                                        "DELETE",
                                        "Password removed. Emailed codes still work.",
                                    )
                                }
                            >
                                Remove password
                            </Button>
                        )}
                    </div>
                </form>
            </CardContent>
        </Card>
    );
}
