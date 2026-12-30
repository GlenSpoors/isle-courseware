"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import DashboardContent from "@components/admin/dashboard-content";
import { Button } from "@/components/ui/button";
import { useMediaLit, useToast } from "@courselit/components-library";
import { UIConstants } from "@courselit/common-models";
import { TOAST_TITLE_ERROR } from "@ui-config/strings";

const { permissions } = UIConstants;

type Use = { kind: string; name: string; keep: boolean };
type Item = {
    mediaId: string;
    originalFileName: string;
    mimeType: string;
    size?: number;
    access?: string;
    file?: string;
    thumbnail?: string;
    caption?: string;
    createdAt?: string;
    shared?: boolean;
    uses: Use[];
};

const KINDS: [string, string][] = [
    ["", "All types"],
    ["image", "Pictures"],
    ["video", "Video"],
    ["audio", "Sound"],
    ["pdf", "PDF"],
    ["other", "Other"],
];
const kindOf = (m: string) =>
    /^image\//.test(m) ? "image" : /^video\//.test(m) ? "video" : /^audio\//.test(m) ? "audio" : m === "application/pdf" ? "pdf" : "other";
const sizeText = (n?: number) =>
    !n ? "" : n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
const field =
    "rounded border border-black bg-white px-2 py-1 text-sm text-black dark:border-white dark:bg-black dark:text-white";

type Audio = { convertWav: boolean; quality: string; sampleRate: string; qualities: [string, string][]; sampleRates: [string, string][] };

/** How WAV uploads become MP3s (lib/audio-settings.ts): every upload in the dashboard follows it. */
function SoundUploads({ field, fail, done }: { field: string; fail: (d: string) => void; done: (d: string) => void }) {
    const [a, setA] = useState<Audio | null>(null);
    const [saving, setSaving] = useState(false);
    useEffect(() => {
        fetch("/api/media/audio-settings")
            .then((r) => (r.ok ? r.json() : null))
            .then((j) => j && setA(j))
            .catch(() => {});
    }, []);
    if (!a) return null;
    const save = async (next: Audio) => {
        setA(next);
        setSaving(true);
        const r = await fetch("/api/media/audio-settings", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ convertWav: next.convertWav, quality: next.quality, sampleRate: next.sampleRate }),
        }).catch(() => null);
        setSaving(false);
        if (!r || !r.ok) return fail("Could not save the sound upload settings.");
        done("Sound upload settings saved.");
    };
    return (
        <section className="rounded border border-black p-3 dark:border-white" data-testid="sound-uploads">
            <h2 className="text-base font-semibold">Sound uploads</h2>
            <label className="mt-1 flex items-center gap-2 text-sm">
                <input
                    type="checkbox"
                    checked={a.convertWav}
                    onChange={(e) => save({ ...a, convertWav: e.target.checked })}
                    data-testid="sound-convert"
                />
                Make WAV uploads into MP3s (only the MP3 is kept)
            </label>
            <div className="mt-2 flex flex-wrap gap-3 text-sm">
                <label className="flex items-center gap-1">
                    Quality
                    <select
                        className={field}
                        value={a.quality}
                        disabled={!a.convertWav}
                        onChange={(e) => save({ ...a, quality: e.target.value })}
                        data-testid="sound-quality"
                    >
                        {a.qualities.map(([v, l]) => (
                            <option key={v} value={v}>{l}</option>
                        ))}
                    </select>
                </label>
                <label className="flex items-center gap-1">
                    Sample rate
                    <select
                        className={field}
                        value={a.sampleRate}
                        disabled={!a.convertWav}
                        onChange={(e) => save({ ...a, sampleRate: e.target.value })}
                        data-testid="sound-rate"
                    >
                        {a.sampleRates.map(([v, l]) => (
                            <option key={v} value={v}>{l}</option>
                        ))}
                    </select>
                </label>
                {saving && <span className="text-muted-foreground">Saving…</span>}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
                To offer a WAV for downloading, put it in a .zip first: zip files are never changed. Files already uploaded
                stay as they are.
            </p>
        </section>
    );
}

/** Every file the site keeps: filter by type and use, see where each is used, Replace (the new file takes over every use) or Delete. */
export default function FilesPage() {
    const { toast } = useToast();
    const [items, setItems] = useState<Item[] | null>(null);
    const [kind, setKind] = useState("");
    const [use, setUse] = useState("");
    const [q, setQ] = useState("");
    const [busy, setBusy] = useState("");
    const [open, setOpen] = useState("");
    const input = useRef<HTMLInputElement>(null);
    const target = useRef<Item | null>(null);
    const { uploadFile, uploadProgress, isUploading } = useMediaLit({
        signatureEndpoint: "/api/media/presigned",
        access: "public",
    });

    const fail = (description: string) => toast({ title: TOAST_TITLE_ERROR, description, variant: "destructive" });

    const load = async () => {
        const res = await fetch("/api/media/files");
        const j = await res.json().catch(() => ({}));
        if (!res.ok) return fail(j.message || "Could not load the files.");
        setItems(j.items);
    };
    useEffect(() => {
        load();
    }, []);

    const shown = useMemo(() => {
        const words = q.trim().toLowerCase();
        return (items || []).filter(
            (m) =>
                (!kind || kindOf(m.mimeType) === kind) &&
                (!use || (use === "used" ? m.uses.length > 0 : m.uses.length === 0)) &&
                (!words || `${m.originalFileName} ${m.caption || ""}`.toLowerCase().includes(words)),
        );
    }, [items, kind, use, q]);

    const startReplace = (m: Item) => {
        target.current = m;
        if (input.current) {
            input.current.accept = kindOf(m.mimeType) === "other" ? "" : m.mimeType.replace(/\/.*/, "/*");
            if (m.mimeType === "application/pdf") input.current.accept = "application/pdf";
            input.current.value = "";
            input.current.click();
        }
    };

    const replaceWith = async (file: File) => {
        const old = target.current;
        if (!old) return;
        setBusy(old.mediaId);
        try {
            const media = await uploadFile(file, { access: old.access === "public" ? "public" : "private" });
            const res = await fetch("/api/media/files", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ from: old.mediaId, to: media.mediaId }),
            });
            const j = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(j.message || "Could not replace the file.");
            toast({
                title: "Replaced",
                description: `${j.changed} place${j.changed === 1 ? "" : "s"} now use ${file.name}. The old file is kept until you delete it.`,
            });
            await load();
        } catch (e: any) {
            fail(e.message || "Could not replace the file.");
        } finally {
            setBusy("");
        }
    };

    const remove = async (m: Item) => {
        if (!window.confirm(`Delete ${m.originalFileName}? This cannot be undone.`)) return;
        setBusy(m.mediaId);
        const res = await fetch("/api/media/files", {
            method: "DELETE",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ mediaId: m.mediaId }),
        });
        const j = await res.json().catch(() => ({}));
        setBusy("");
        if (!res.ok) return fail(j.message || "Could not delete the file.");
        setItems((list) => (list || []).filter((x) => x.mediaId !== m.mediaId));
    };

    return (
        <DashboardContent breadcrumbs={[{ label: "Files", href: "#" }]} permissions={[permissions.manageSite]}>
            <div className="space-y-4" data-testid="files-page">
                <h1 className="text-3xl font-semibold">Files</h1>
                <p className="text-sm text-muted-foreground">
                    Every picture and file the site keeps. Replace puts a new file in every place the old one is
                    used (records already given out, like invoices and access records, keep the old one).
                </p>
                <SoundUploads field={field} fail={fail} done={(d) => toast({ title: "Saved", description: d })} />
                <div className="flex flex-wrap items-center gap-2">
                    <select className={field} value={kind} onChange={(e) => setKind(e.target.value)} data-testid="files-kind">
                        {KINDS.map(([v, l]) => (
                            <option key={v} value={v}>
                                {l}
                            </option>
                        ))}
                    </select>
                    <select className={field} value={use} onChange={(e) => setUse(e.target.value)} data-testid="files-use">
                        <option value="">Used and unused</option>
                        <option value="used">Used</option>
                        <option value="unused">Not used</option>
                    </select>
                    <input
                        className={field}
                        placeholder="Search names"
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        data-testid="files-search"
                    />
                    <span className="text-sm text-muted-foreground" data-testid="files-count">
                        {items ? `${shown.length} of ${items.length}` : "Loading…"}
                    </span>
                    {isUploading && <span className="text-sm">Uploading {Math.round(uploadProgress)}%</span>}
                </div>
                <input
                    ref={input}
                    type="file"
                    className="hidden"
                    data-testid="files-input"
                    onChange={(e) => e.target.files?.[0] && replaceWith(e.target.files[0])}
                />
                <ul className="divide-y border-y">
                    {shown.map((m) => (
                        <li key={m.mediaId} className="flex items-start gap-3 py-2" data-testid="file-row" data-id={m.mediaId}>
                            <div className="h-14 w-14 shrink-0 overflow-hidden rounded bg-muted">
                                {m.thumbnail && (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={m.thumbnail} alt="" className="h-full w-full object-cover" />
                                )}
                            </div>
                            <div className="min-w-0 flex-1 text-sm">
                                <div className="truncate font-medium">{m.originalFileName}</div>
                                <div className="text-xs text-muted-foreground">
                                    {[kindOf(m.mimeType), sizeText(m.size), m.access === "public" ? "public" : "private", m.shared ? "from the library" : ""]
                                        .filter(Boolean)
                                        .join(" · ")}
                                </div>
                                <button
                                    type="button"
                                    className="text-xs underline"
                                    data-testid="file-uses"
                                    onClick={() => setOpen(open === m.mediaId ? "" : m.mediaId)}
                                >
                                    {m.uses.length ? `Used in ${m.uses.length} place${m.uses.length === 1 ? "" : "s"}` : "Not used"}
                                </button>
                                {open === m.mediaId && m.uses.length > 0 && (
                                    <ul className="mt-1 text-xs">
                                        {m.uses.map((u, i) => (
                                            <li key={i}>
                                                {u.kind}: {u.name}
                                                {u.keep ? " (kept as it was)" : ""}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                            <div className="flex shrink-0 gap-1">
                                {m.file && m.access === "public" && (
                                    <a href={m.file} target="_blank" rel="noopener" className="rounded border px-2 py-1 text-xs">
                                        Open
                                    </a>
                                )}
                                <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={!!busy}
                                    onClick={() => startReplace(m)}
                                    data-testid="file-replace"
                                >
                                    {busy === m.mediaId ? "Working…" : "Replace"}
                                </Button>
                                {m.uses.length === 0 && (
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        disabled={!!busy}
                                        onClick={() => remove(m)}
                                        data-testid="file-delete"
                                    >
                                        Delete
                                    </Button>
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
                {items && !shown.length && <p className="text-sm">No files match.</p>}
            </div>
        </DashboardContent>
    );
}
