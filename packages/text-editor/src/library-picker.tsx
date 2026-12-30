import React, { useEffect, useState } from "react";

/**
 * "Choose from library" inside the text: the site's public pictures (the same list as the picture fields use,
 * /api/media/library). Only people who edit the site's content may use it; `canUseLibrary` asks once per page.
 */
type Item = { mediaId: string; originalFileName: string; thumbnail?: string; file?: string; caption?: string };

const asked = new Map<string, Promise<boolean>>();
export function canUseLibrary(url: string): Promise<boolean> {
    if (!asked.has(url)) {
        asked.set(
            url,
            fetch(`${url}/api/media/library?page=1`, { credentials: "same-origin" })
                .then((r) => r.ok)
                .catch(() => false),
        );
    }
    return asked.get(url)!;
}

export function useLibraryAllowed(url: string, on: boolean) {
    const [ok, setOk] = useState(false);
    useEffect(() => {
        if (!on) return;
        let live = true;
        canUseLibrary(url).then((v) => live && setOk(v));
        return () => {
            live = false;
        };
    }, [url, on]);
    return ok;
}

export default function LibraryPicker({
    url,
    onPick,
    onClose,
}: {
    url: string;
    onPick: (picture: { src: string; alt: string }) => void;
    onClose: () => void;
}) {
    const [items, setItems] = useState<Item[]>([]);
    const [page, setPage] = useState(1);
    const [more, setMore] = useState(false);
    const [problem, setProblem] = useState("");
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        let live = true;
        setBusy(true);
        fetch(`${url}/api/media/library?page=${page}`, { credentials: "same-origin" })
            .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
            .then(({ ok, j }) => {
                if (!live) return;
                if (!ok) throw new Error(j.message || "The library could not be opened.");
                setItems((list) => (page === 1 ? j.items : [...list, ...j.items]));
                setMore(!!j.hasMore);
            })
            .catch((e) => live && setProblem(e.message))
            .finally(() => live && setBusy(false));
        return () => {
            live = false;
        };
    }, [url, page]);

    const pick = async (m: Item) => {
        setBusy(true);
        try {
            const r = await fetch(`${url}/api/media/library`, {
                method: "POST",
                credentials: "same-origin",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ mediaId: m.mediaId }),
            });
            const j = await r.json();
            if (!r.ok || !j.media?.file) throw new Error(j.message || "That picture could not be used.");
            onPick({ src: j.media.file, alt: m.caption || m.originalFileName });
        } catch (e: any) {
            setProblem(e.message);
            setBusy(false);
        }
    };

    return (
        <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
            role="dialog"
            aria-label="Picture library"
            data-testid="text-library"
            onClick={(e) => e.target === e.currentTarget && onClose()}
        >
            <div className="max-h-full w-full max-w-2xl overflow-auto rounded-lg bg-white p-4 text-black shadow-xl">
                <h2 className="mb-1 text-lg font-semibold">Picture library</h2>
                <p className="mb-3 text-sm text-neutral-600">Pick a picture to put in the text. It stays in the library.</p>
                {problem && <p className="mb-3 text-sm text-red-600">{problem}</p>}
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {items.map((m) => (
                        <button
                            key={m.mediaId}
                            type="button"
                            disabled={busy}
                            className="aspect-square overflow-hidden rounded border border-neutral-300 bg-neutral-100 hover:border-black"
                            title={m.originalFileName}
                            data-testid="text-library-item"
                            onClick={() => pick(m)}
                        >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={m.file || m.thumbnail} alt={m.caption || m.originalFileName} className="h-full w-full object-cover" />
                        </button>
                    ))}
                </div>
                {!busy && !items.length && !problem && <p className="text-sm">The library is empty.</p>}
                <div className="mt-4 flex justify-end gap-2">
                    {more && (
                        <button
                            type="button"
                            disabled={busy}
                            className="rounded-md border border-black bg-white px-3 py-1 text-sm hover:bg-neutral-200"
                            onClick={() => setPage(page + 1)}
                        >
                            More
                        </button>
                    )}
                    <button
                        type="button"
                        className="rounded-md border border-black bg-white px-3 py-1 text-sm hover:bg-neutral-200"
                        onClick={onClose}
                    >
                        Close
                    </button>
                </div>
            </div>
        </div>
    );
}
