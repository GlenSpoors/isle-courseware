"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@components/ui/card";
import { Button } from "@components/ui/button";
import { Textarea } from "@components/ui/textarea";

/** My profile → Leaving: ask for the account to be deleted, or take the request back (app/api/account/leave). */
export default function LeavingCard() {
    const [state, setState] = useState<{ at: string | null; owner: boolean } | null>(null);
    const [open, setOpen] = useState(false);
    const [note, setNote] = useState("");
    const [msg, setMsg] = useState("");
    const [busy, setBusy] = useState(false);

    const load = () =>
        fetch("/api/account/leave")
            .then((r) => (r.ok ? r.json() : null))
            .then((j) => j && setState(j))
            .catch(() => {});
    useEffect(() => {
        if (typeof fetch !== "function") return;
        void load();
    }, []);
    const send = async (method: "POST" | "DELETE", done: string) => {
        setBusy(true);
        const r = await fetch("/api/account/leave", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ note }) }).catch(() => null);
        const j = await r?.json().catch(() => ({}));
        setMsg(r?.ok ? done : j?.message || "That did not work. Try again.");
        if (r?.ok) {
            setOpen(false);
            setNote("");
            await load();
        }
        setBusy(false);
    };

    if (!state || state.owner) return null;
    return (
        <Card className="mt-4" data-testid="leaving-card">
            <CardHeader>
                <CardTitle>Leaving</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
                {state.at ? (
                    <>
                        <p>You asked for your account to be deleted on {new Date(state.at).toLocaleDateString()}. We will email you when it is done.</p>
                        <Button type="button" variant="outline" disabled={busy} onClick={() => send("DELETE", "Your request has been taken back.")}>
                            Take the request back
                        </Button>
                    </>
                ) : (
                    <>
                        <p>
                            Ask us to delete your account. You lose access to everything you have here, bought items too, and any subscription stops, with no
                            refund. Your coursework, posts and personal details go. We keep only what the law and our privacy page say, such as paid
                            invoices. Nothing happens until we have read your request.
                        </p>
                        {open ? (
                            <form
                                className="space-y-3"
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    void send("POST", "Sent. We have emailed you a copy.");
                                }}
                            >
                                <Textarea aria-label="Anything to add (optional)" placeholder="Anything to add (optional)" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
                                <div className="flex gap-2">
                                    <Button type="submit" variant="destructive" disabled={busy}>
                                        Ask to delete my account
                                    </Button>
                                    <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                                        Cancel
                                    </Button>
                                </div>
                            </form>
                        ) : (
                            <Button type="button" variant="outline" onClick={() => setOpen(true)}>
                                Ask to leave
                            </Button>
                        )}
                    </>
                )}
                <p role="status">{msg}</p>
            </CardContent>
        </Card>
    );
}
