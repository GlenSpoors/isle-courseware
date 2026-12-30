"use client";

import { useEffect, useRef, useState } from "react";
import DashboardContent from "@components/admin/dashboard-content";
import { Button } from "@/components/ui/button";

type Mine = { id: string; type: string; subject: string; status: string; files: number; at: string };
const field =
    "w-full rounded border border-black bg-white px-2 py-1 text-sm text-black dark:border-white dark:bg-black dark:text-white";
const TYPES: [string, string][] = [
    ["abuse", "Abuse or harassment"],
    ["theft", "Theft of work"],
    ["nonpayment", "Not paid for work"],
    ["nondelivery", "Work not handed over"],
    ["other", "Something else"],
];
const MAX = 5 * 1024 * 1024;

/**
 * Report a problem (every signed-in member): abuse, stolen work, not being paid, work not handed over. Only the people who
 * run the site read reports; each one stays on the reporter's file, and the reporter sees where theirs are up to here.
 */
export default function ReportPage() {
    const [mine, setMine] = useState<Mine[] | null>(null);
    const [f, setF] = useState({ type: "abuse", subject: "", link: "", text: "" });
    const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const files = useRef<HTMLInputElement>(null);

    const load = async () => {
        const r = await fetch("/api/reports");
        if (r.ok) setMine((await r.json()).reports);
    };
    useEffect(() => {
        const q = new URLSearchParams(location.search);
        setF((x) => ({ ...x, subject: q.get("about") || "", link: q.get("link") || "" }));
        load();
    }, []);

    const send = async (e: React.FormEvent) => {
        e.preventDefault();
        const picked = Array.from(files.current?.files ?? []);
        if (picked.length > 6) return setMsg({ ok: false, text: "Up to six files, please." });
        const big = picked.find((x) => x.size > MAX);
        if (big) return setMsg({ ok: false, text: `${big.name} is larger than 5 MB.` });
        const body = new FormData();
        for (const [k, v] of Object.entries(f)) body.set(k, v);
        for (const x of picked) body.append("files", x);
        setBusy(true);
        setMsg({ ok: true, text: "Sending… this can take a few seconds." });
        const r = await fetch("/api/reports", { method: "POST", body });
        const j = await r.json().catch(() => ({}));
        setBusy(false);
        if (!r.ok) return setMsg({ ok: false, text: j.message || "Could not send it; try again." });
        setMsg({ ok: true, text: "Thank you. Your report has reached us. You can see where it is up to below." });
        setF({ type: "abuse", subject: "", link: "", text: "" });
        if (files.current) files.current.value = "";
        load();
    };

    return (
        <DashboardContent breadcrumbs={[{ label: "Report a problem", href: "#" }]}>
            <div className="max-w-3xl space-y-4" data-testid="report-page">
                <h1 className="text-3xl font-semibold">Report a problem</h1>
                <p className="text-sm text-muted-foreground">
                    Tell us about abuse or harassment, work that was taken or copied, not being paid, or work that was not
                    handed over. Only the people who run this site read reports. Each report stays on your file with us,
                    and you can see where yours are up to below.
                </p>
                <form onSubmit={send} className="space-y-2 rounded border p-4" data-testid="report-form">
                    <label className="block text-sm font-medium" htmlFor="rp-type">What kind of problem</label>
                    <select id="rp-type" className={field} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
                        {TYPES.map(([v, l]) => (
                            <option key={v} value={v}>{l}</option>
                        ))}
                    </select>
                    <label className="block text-sm font-medium" htmlFor="rp-subject">Who or what it is about</label>
                    <input id="rp-subject" className={field} required maxLength={150} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} />
                    <label className="block text-sm font-medium" htmlFor="rp-link">A link to it (optional: a post, a page, a profile)</label>
                    <input id="rp-link" className={field} type="url" maxLength={500} value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} />
                    <label className="block text-sm font-medium" htmlFor="rp-text">What happened</label>
                    <textarea id="rp-text" className={field} required rows={7} maxLength={6000} placeholder="What happened, when, and anything you have already tried" value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} />
                    <label className="block text-sm font-medium" htmlFor="rp-files">Proof (optional: up to 6 pictures or PDFs, 5 MB each)</label>
                    <input id="rp-files" ref={files} type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" className="text-sm" />
                    <p className="text-xs text-muted-foreground">Screenshots of messages, invoices, contracts, your original files. Only the people who run the site can open them.</p>
                    <div className="flex items-center gap-3 pt-1">
                        <Button type="submit" disabled={busy} data-testid="report-send">{busy ? "Sending…" : "Send the report"}</Button>
                        {msg && (
                            <p role="status" data-testid="report-msg" className={`text-sm ${msg.ok ? "" : "text-red-700"}`}>{msg.text}</p>
                        )}
                    </div>
                </form>
                <h2 className="text-xl font-semibold">Your reports</h2>
                {mine && !mine.length && <p className="text-sm">You have not sent any.</p>}
                <ul className="space-y-1 text-sm">
                    {mine?.map((m) => (
                        <li key={m.id} data-testid="my-report">
                            {new Date(m.at).toLocaleDateString()} · {m.type}: {m.subject}
                            {m.files ? ` · ${m.files} file${m.files === 1 ? "" : "s"}` : ""} · <b data-testid="my-report-status">{m.status}</b>
                        </li>
                    ))}
                </ul>
            </div>
        </DashboardContent>
    );
}
