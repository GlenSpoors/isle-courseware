"use client";

import { useEffect, useState } from "react";
import DashboardContent from "@components/admin/dashboard-content";
import { Button } from "@/components/ui/button";
import { UIConstants } from "@courselit/common-models";

const { permissions } = UIConstants;

type Held = { id: string; label: string; email: string; ip: string; reasons: string[]; at: string; summary: string };
type Block = { id: string; kind: "email" | "domain" | "ip"; value: string; note?: string; hits: number; at: string };
const KIND = { email: "email address", domain: "domain", ip: "internet address" };
const field =
    "rounded border border-black bg-white px-2 py-1 text-sm text-black dark:border-white dark:bg-black dark:text-white";

/** The spam guard's list: forms held for a check (Release / Delete / Block), and who is blocked. */
export default function HeldPage() {
    const [data, setData] = useState<{ held: Held[]; blocks: Block[] } | null>(null);
    const [msg, setMsg] = useState("");
    const [form, setForm] = useState({ kind: "email", value: "", note: "" });

    const load = async () => {
        const r = await fetch("/api/spam-guard");
        if (r.ok) setData(await r.json());
        else setMsg("Could not load the list.");
    };
    useEffect(() => {
        load();
    }, []);
    const post = async (body: any, done: string) => {
        const r = await fetch("/api/spam-guard", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
        });
        const j = await r.json().catch(() => ({}));
        setMsg(r.ok ? done : j.message || "Could not do that.");
        await load();
        return r.ok;
    };

    return (
        <DashboardContent breadcrumbs={[{ label: "Held and blocked", href: "#" }]} permissions={[permissions.manageSite]}>
            <div className="space-y-4" data-testid="held-page">
                <h1 className="text-3xl font-semibold">Held and blocked</h1>
                <p className="text-sm text-muted-foreground">
                    Website contact messages that looked like spam wait here (a throwaway email address, sent by a
                    program, many links). Release one and it goes on as if just sent; delete it and nothing happens.
                    Blocking an email address, its domain or an internet address quietly drops its messages and
                    sign-in codes from then on. Held messages go after 30 days.
                </p>
                <p className="text-sm" role="status" data-testid="held-msg">
                    {msg}
                </p>
                <h2 className="text-xl font-semibold">Held</h2>
                {data && !data.held.length && <p className="text-sm">Nothing held.</p>}
                <ul className="space-y-2">
                    {data?.held.map((h) => (
                        <li key={h.id} className="rounded border p-3 text-sm" data-testid="held-item">
                            <div>
                                <b>{h.label}</b>{" "}
                                <span className="text-muted-foreground">
                                    · {new Date(h.at).toLocaleString()} · {h.email || "no email"} · {h.ip}
                                </span>
                            </div>
                            <p className="my-1 whitespace-pre-wrap">{h.summary}</p>
                            <p className="my-1 text-xs text-muted-foreground">Held for: {h.reasons.join(", ")}</p>
                            <div className="flex flex-wrap gap-1">
                                <Button size="sm" onClick={() => post({ action: "release", id: h.id }, "Released: it has gone on.")} data-testid="held-release">
                                    Release
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => post({ action: "delete", id: h.id }, "Deleted.")}>
                                    Delete
                                </Button>
                                {h.email && (
                                    <>
                                        <Button size="sm" variant="outline" onClick={() => post({ action: "block", fromHeld: h.id, kind: "email" }, "Blocked.")}>
                                            Block address
                                        </Button>
                                        <Button size="sm" variant="outline" onClick={() => post({ action: "block", fromHeld: h.id, kind: "domain" }, "Blocked.")} data-testid="held-block-domain">
                                            Block domain
                                        </Button>
                                    </>
                                )}
                                <Button size="sm" variant="outline" onClick={() => post({ action: "block", fromHeld: h.id, kind: "ip" }, "Blocked.")}>
                                    Block internet address
                                </Button>
                            </div>
                        </li>
                    ))}
                </ul>
                <h2 className="text-xl font-semibold">Blocked</h2>
                <form
                    className="flex flex-wrap items-center gap-2"
                    onSubmit={async (e) => {
                        e.preventDefault();
                        if (await post({ action: "block", ...form }, "Blocked.")) setForm({ ...form, value: "", note: "" });
                    }}
                >
                    <select className={field} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                        <option value="email">Email address</option>
                        <option value="domain">Domain</option>
                        <option value="ip">Internet address</option>
                    </select>
                    <input className={field} required placeholder="e.g. spam@example.com" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} data-testid="block-value" />
                    <input className={field} placeholder="Note (optional)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
                    <Button size="sm" type="submit">
                        Block
                    </Button>
                </form>
                {data && !data.blocks.length && <p className="text-sm text-muted-foreground">Nobody is blocked.</p>}
                <ul className="space-y-1">
                    {data?.blocks.map((b) => (
                        <li key={b.id} className="flex items-center gap-2 text-sm" data-testid="block-item">
                            <b>{b.value}</b>
                            <span className="text-muted-foreground">
                                · {KIND[b.kind]} · since {String(b.at).slice(0, 10)} · stopped {b.hits}
                                {b.note ? ` · ${b.note}` : ""}
                            </span>
                            <Button size="sm" variant="outline" onClick={() => post({ action: "unblock", id: b.id }, "Unblocked.")}>
                                Unblock
                            </Button>
                        </li>
                    ))}
                </ul>
            </div>
        </DashboardContent>
    );
}
