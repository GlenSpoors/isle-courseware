"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@components/ui/card";
import { Button } from "@components/ui/button";

type Ask = { id: string; userId: string; name: string; email: string; note: string; at: string; has: string[]; blocked: boolean; self: boolean };

/** Top of the Users page, only while someone waits: members who asked for their account to be deleted (app/api/account/leave). */
export default function LeaveRequests({ onChange }: { onChange?: () => void }) {
    const [list, setList] = useState<Ask[]>([]);
    const [msg, setMsg] = useState("");
    const [busy, setBusy] = useState(false);
    const load = () =>
        fetch("/api/account/leave?all=1")
            .then((r) => (r.ok ? r.json() : null))
            .then((j) => j && setList(j.requests))
            .catch(() => {});
    useEffect(() => {
        void load();
    }, []);
    const decide = async (a: Ask, action: "remove" | "decline") => {
        let note = "";
        if (action === "decline") {
            note = window.prompt("Why? Your words are emailed to them.")?.trim() || "";
            if (!note) return;
        } else if (!window.confirm(`Delete ${a.name || a.email} for good? This cannot be undone. They are emailed when it is done.`)) return;
        setBusy(true);
        const r = await fetch("/api/account/leave", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: a.id, action, note }) }).catch(() => null);
        const j = await r?.json().catch(() => ({}));
        setMsg(r?.ok ? (action === "remove" ? "Removed. They have been emailed." : "Declined. They have been emailed.") : j?.message || "That did not work.");
        await load();
        setBusy(false);
        if (r?.ok) onChange?.();
    };
    if (!list.length && !msg) return null;
    return (
        <Card className="mb-4" data-testid="leave-requests">
            <CardHeader>
                <CardTitle>Asked to leave</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
                <p role="status">{msg}</p>
                {list.map((a) => (
                    <div key={a.id} className="space-y-2 rounded border p-3" data-testid="leave-request">
                        <p>
                            <Link className="font-semibold underline" href={`/dashboard/users/${a.userId}`}>
                                {a.name || a.email}
                            </Link>{" "}
                            <span className="text-muted-foreground">
                                · {a.email} · asked {new Date(a.at).toLocaleDateString()}
                            </span>
                        </p>
                        {a.note && <p className="whitespace-pre-line">“{a.note}”</p>}
                        <ul className="list-disc pl-5">
                            {a.has.length ? a.has.map((h) => <li key={h}>{h}</li>) : <li>Only the account itself</li>}
                        </ul>
                        <div className="flex flex-wrap gap-2">
                            <Button type="button" variant="destructive" disabled={busy || a.blocked || a.self} onClick={() => decide(a, "remove")}>
                                Remove them
                            </Button>
                            <Button type="button" variant="outline" disabled={busy} onClick={() => decide(a, "decline")}>
                                Decline with a note
                            </Button>
                            {a.self && <span className="self-center text-muted-foreground">Your own request: someone else has to decide it.</span>}
                        </div>
                    </div>
                ))}
            </CardContent>
        </Card>
    );
}
