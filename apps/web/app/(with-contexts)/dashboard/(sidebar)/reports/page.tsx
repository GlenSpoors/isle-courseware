"use client";

import { useEffect, useState } from "react";
import DashboardContent from "@components/admin/dashboard-content";
import { UIConstants } from "@courselit/common-models";

const { permissions } = UIConstants;

type Rep = {
    id: string;
    type: string;
    typeLabel: string;
    subject: string;
    link: string;
    text: string;
    by: string;
    byName: string;
    byEmail: string;
    reporterReports: number;
    files: { n: number; name: string; type: string; size: number }[];
    status: string;
    note: string;
    history: { at: string; from: string; to: string }[];
    at: string;
};
const field =
    "rounded border border-black bg-white px-2 py-1 text-sm text-black dark:border-white dark:bg-black dark:text-white";
const DONE = new Set(["resolved", "insufficient"]);

/**
 * Reports from members (people who manage the site or its users). Abuse comes first, then the oldest open ones. Opening
 * one marks it viewed. The number beside a reporter is how many reports they have made in all (their file).
 */
export default function ReportsPage() {
    const [data, setData] = useState<{ reports: Rep[]; statuses: [string, string][] } | null>(null);
    const [msg, setMsg] = useState("");

    const load = async () => {
        const r = await fetch("/api/reports?all=1");
        if (r.ok) setData(await r.json());
        else setMsg("Could not load the reports.");
    };
    useEffect(() => {
        load();
    }, []);
    const patch = async (id: string, body: any) => {
        const r = await fetch("/api/reports", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, ...body }) });
        setMsg(r.ok ? "Saved." : "Could not save it.");
        if (r.ok && body.status) setData((d) => d && { ...d, reports: d.reports.map((x) => (x.id === id ? { ...x, status: body.status } : x)) });
    };
    const label = (s: string) => data?.statuses.find(([v]) => v === s)?.[1] ?? s;

    return (
        <DashboardContent breadcrumbs={[{ label: "Reports", href: "#" }]} permissions={[permissions.manageSite, permissions.manageUsers]}>
            <div className="space-y-4" data-testid="reports-page">
                <h1 className="text-3xl font-semibold">Reports</h1>
                <p className="text-sm text-muted-foreground">
                    What members have reported (Report a problem, in their dashboard menu). Abuse comes first, then the
                    oldest open ones. Opening a report marks it viewed; the member sees each change of status. The
                    number beside a reporter is how many reports they have made in all. Proof files open only here.
                </p>
                <p className="text-sm" role="status" data-testid="reports-msg">{msg}</p>
                {data && !data.reports.length && <p className="text-sm">No reports.</p>}
                {data?.reports.map((r) => (
                    <details
                        key={r.id}
                        className={`rounded border p-3 text-sm ${r.type === "abuse" && !DONE.has(r.status) ? "border-red-700" : ""}`}
                        data-testid="report-item"
                        data-id={r.id}
                        onToggle={(e) => {
                            if ((e.target as HTMLDetailsElement).open && r.status === "unviewed") patch(r.id, { status: "viewed" });
                        }}
                    >
                        <summary className="cursor-pointer">
                            <b>{r.typeLabel}</b>: {r.subject}{" "}
                            <span className="text-muted-foreground">
                                · {new Date(r.at).toLocaleDateString()} · <span data-testid="report-status">{label(r.status)}</span>
                            </span>
                        </summary>
                        <div className="mt-2 space-y-2">
                            <p className="text-muted-foreground" data-testid="report-from">
                                From {r.byName} ({r.byEmail}) · {r.reporterReports} report{r.reporterReports === 1 ? "" : "s"} made in all
                                {r.link && (
                                    <>
                                        {" "}· <a className="underline" href={r.link} target="_blank" rel="noopener noreferrer">the link they gave</a>
                                    </>
                                )}
                            </p>
                            <p className="whitespace-pre-line">{r.text}</p>
                            {r.files.length > 0 && (
                                <p className="flex flex-wrap gap-2">
                                    {r.files.map((f) => (
                                        <a key={f.n} className="rounded border px-2 py-0.5 underline" href={`/api/reports/file?id=${r.id}&n=${f.n}`} target="_blank" rel="noopener" data-testid="report-file">
                                            {f.name} ({Math.max(1, Math.round(f.size / 1024))} KB)
                                        </a>
                                    ))}
                                </p>
                            )}
                            <label className="flex items-center gap-2">
                                Status
                                <select className={field} value={r.status} onChange={(e) => patch(r.id, { status: e.target.value })} data-testid="report-set-status">
                                    {data.statuses.map(([v, l]) => (
                                        <option key={v} value={v}>{l}</option>
                                    ))}
                                </select>
                            </label>
                            <label className="block">
                                Your notes (only people who manage reports see them)
                                <textarea className={`${field} mt-1 block w-full`} rows={3} defaultValue={r.note} onBlur={(e) => e.target.value !== r.note && patch(r.id, { note: e.target.value })} />
                            </label>
                            {r.history.length > 0 && (
                                <p className="text-xs text-muted-foreground">
                                    {r.history.map((h) => `${new Date(h.at).toLocaleDateString()}: ${label(h.to)}`).join(" · ")}
                                </p>
                            )}
                        </div>
                    </details>
                ))}
            </div>
        </DashboardContent>
    );
}
