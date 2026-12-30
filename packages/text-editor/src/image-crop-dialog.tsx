import React, { useCallback, useEffect, useRef, useState } from "react";

type Mode = "move" | "n" | "s" | "e" | "w" | "nw" | "ne" | "sw" | "se";

interface Box {
    x: number;
    y: number;
    w: number;
    h: number;
}

const MIN = 24; // smallest crop edge, in screen pixels

const HANDLES: { mode: Mode; style: React.CSSProperties; cursor: string }[] = [
    { mode: "nw", style: { left: 0, top: 0 }, cursor: "nwse-resize" },
    { mode: "n", style: { left: "50%", top: 0 }, cursor: "ns-resize" },
    { mode: "ne", style: { left: "100%", top: 0 }, cursor: "nesw-resize" },
    { mode: "e", style: { left: "100%", top: "50%" }, cursor: "ew-resize" },
    { mode: "se", style: { left: "100%", top: "100%" }, cursor: "nwse-resize" },
    { mode: "s", style: { left: "50%", top: "100%" }, cursor: "ns-resize" },
    { mode: "sw", style: { left: 0, top: "100%" }, cursor: "nesw-resize" },
    { mode: "w", style: { left: 0, top: "50%" }, cursor: "ew-resize" },
];

const RATIOS: { label: string; ratio: number | null }[] = [
    { label: "Free", ratio: null },
    { label: "Square", ratio: 1 },
    { label: "4:3", ratio: 4 / 3 },
    { label: "16:9", ratio: 16 / 9 },
    { label: "Wide banner 4:1", ratio: 4 },
];

interface Props {
    /** Address of the picture to crop. */
    src: string;
    fileName?: string;
    onCancel: () => void;
    /** Receives the cropped picture as a file, ready to upload. */
    onApply: (file: File) => Promise<void>;
}

/**
 * Crop a picture by dragging the corners and edges of a box. The result is a new
 * picture; the original is left alone.
 */
export default function ImageCropDialog({
    src,
    fileName = "picture",
    onCancel,
    onApply,
}: Props) {
    const [blobUrl, setBlobUrl] = useState<string | null>(null);
    const [mime, setMime] = useState("image/png");
    const [error, setError] = useState("");
    const [natural, setNatural] = useState<{ w: number; h: number } | null>(
        null,
    );
    const [view, setView] = useState<{ w: number; h: number } | null>(null);
    const [box, setBox] = useState<Box | null>(null);
    const [busy, setBusy] = useState(false);
    const imgRef = useRef<HTMLImageElement | null>(null);
    const drag = useRef<{
        mode: Mode;
        startX: number;
        startY: number;
        start: Box;
    } | null>(null);

    // Fetch the picture ourselves so it can be drawn to a canvas.
    useEffect(() => {
        let url: string | null = null;
        let cancelled = false;
        (async () => {
            try {
                const response = await fetch(src, { mode: "cors" });
                if (!response.ok) throw new Error(String(response.status));
                const blob = await response.blob();
                if (cancelled) return;
                setMime(blob.type || "image/png");
                url = URL.createObjectURL(blob);
                setBlobUrl(url);
            } catch {
                if (!cancelled) {
                    setError(
                        "This picture can't be opened for cropping. Its storage may not allow it.",
                    );
                }
            }
        })();
        return () => {
            cancelled = true;
            if (url) URL.revokeObjectURL(url);
        };
    }, [src]);

    const onLoad = () => {
        const img = imgRef.current;
        if (!img) return;
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        const maxW = Math.min(760, window.innerWidth - 80);
        const maxH = Math.max(200, window.innerHeight * 0.55);
        const scale = Math.min(maxW / w, maxH / h, 1);
        const v = { w: Math.round(w * scale), h: Math.round(h * scale) };
        setNatural({ w, h });
        setView(v);
        setBox({ x: 0, y: 0, w: v.w, h: v.h });
    };

    const clamp = useCallback(
        (b: Box): Box => {
            if (!view) return b;
            const w = Math.min(Math.max(b.w, MIN), view.w);
            const h = Math.min(Math.max(b.h, MIN), view.h);
            return {
                w,
                h,
                x: Math.min(Math.max(b.x, 0), view.w - w),
                y: Math.min(Math.max(b.y, 0), view.h - h),
            };
        },
        [view],
    );

    useEffect(() => {
        const move = (event: PointerEvent) => {
            const d = drag.current;
            if (!d || !view) return;
            const dx = event.clientX - d.startX;
            const dy = event.clientY - d.startY;
            const { x, y, w, h } = d.start;
            let next: Box = { x, y, w, h };
            if (d.mode === "move") {
                next = { x: x + dx, y: y + dy, w, h };
                next.x = Math.min(Math.max(next.x, 0), view.w - w);
                next.y = Math.min(Math.max(next.y, 0), view.h - h);
                setBox(next);
                return;
            }
            let left = x;
            let top = y;
            let right = x + w;
            let bottom = y + h;
            if (d.mode.includes("w")) left = Math.min(x + dx, right - MIN);
            if (d.mode.includes("e")) right = Math.max(x + w + dx, left + MIN);
            if (d.mode.includes("n")) top = Math.min(y + dy, bottom - MIN);
            if (d.mode.includes("s")) bottom = Math.max(y + h + dy, top + MIN);
            left = Math.max(left, 0);
            top = Math.max(top, 0);
            right = Math.min(right, view.w);
            bottom = Math.min(bottom, view.h);
            setBox({ x: left, y: top, w: right - left, h: bottom - top });
        };
        const up = () => {
            drag.current = null;
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
        return () => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
        };
    }, [view]);

    const startDrag = (mode: Mode) => (event: React.PointerEvent) => {
        if (!box) return;
        event.preventDefault();
        event.stopPropagation();
        drag.current = {
            mode,
            startX: event.clientX,
            startY: event.clientY,
            start: box,
        };
    };

    const applyRatio = (ratio: number | null) => {
        if (!view) return;
        if (ratio === null) {
            setBox({ x: 0, y: 0, w: view.w, h: view.h });
            return;
        }
        let w = view.w;
        let h = w / ratio;
        if (h > view.h) {
            h = view.h;
            w = h * ratio;
        }
        setBox(clamp({ x: (view.w - w) / 2, y: (view.h - h) / 2, w, h }));
    };

    const apply = async () => {
        const img = imgRef.current;
        if (!img || !natural || !view || !box) return;
        setBusy(true);
        try {
            const scale = natural.w / view.w;
            const sx = Math.round(box.x * scale);
            const sy = Math.round(box.y * scale);
            const sw = Math.max(1, Math.round(box.w * scale));
            const sh = Math.max(1, Math.round(box.h * scale));
            const canvas = document.createElement("canvas");
            canvas.width = sw;
            canvas.height = sh;
            canvas.getContext("2d")!.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
            const toBlob = (type: string, quality?: number) =>
                new Promise<Blob | null>((resolve) =>
                    canvas.toBlob(resolve, type, quality),
                );
            let type = mime === "image/jpeg" ? "image/jpeg" : "image/png";
            let blob = await toBlob(type, 0.92);
            // A big PNG is re-saved as WebP so it stays small enough to upload.
            if (blob && type === "image/png" && blob.size > 1.8 * 1024 * 1024) {
                type = "image/webp";
                blob = (await toBlob(type, 0.9)) ?? blob;
            }
            if (!blob) throw new Error("The picture could not be cropped.");
            const extension = type === "image/jpeg" ? "jpg" : type.split("/")[1];
            const base = fileName.replace(/\.[a-z0-9]+$/i, "");
            await onApply(
                new File([blob], `${base}-cropped.${extension}`, { type }),
            );
        } catch (err: any) {
            setError(err?.message || "The picture could not be cropped.");
            setBusy(false);
        }
    };

    return (
        <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Crop picture"
            data-testid="image-crop-dialog"
        >
            <div className="max-h-full max-w-full overflow-auto rounded-lg bg-white p-4 text-black shadow-xl">
                <h2 className="mb-1 text-lg font-semibold">Crop picture</h2>
                <p className="mb-3 text-sm text-neutral-600">
                    Drag the corners and edges of the box. Drag inside the box
                    to move it.
                </p>
                <div className="mb-3 flex flex-wrap gap-2">
                    {RATIOS.map(({ label, ratio }) => (
                        <button
                            key={label}
                            type="button"
                            className="rounded-md border border-black bg-white px-2 py-1 text-xs hover:bg-neutral-200"
                            onClick={() => applyRatio(ratio)}
                        >
                            {label}
                        </button>
                    ))}
                </div>
                {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
                {blobUrl && (
                    <div
                        className="relative mx-auto select-none overflow-hidden bg-neutral-200"
                        style={
                            view
                                ? { width: view.w, height: view.h }
                                : { visibility: "hidden" }
                        }
                    >
                        <img
                            ref={imgRef}
                            src={blobUrl}
                            alt=""
                            draggable={false}
                            onLoad={onLoad}
                            style={
                                view
                                    ? { width: view.w, height: view.h }
                                    : undefined
                            }
                        />
                        {box && (
                            <div
                                data-testid="crop-box"
                                className="absolute cursor-move border-2 border-white"
                                style={{
                                    left: box.x,
                                    top: box.y,
                                    width: box.w,
                                    height: box.h,
                                    boxShadow: "0 0 0 9999px rgba(0,0,0,0.55)",
                                    touchAction: "none",
                                }}
                                onPointerDown={startDrag("move")}
                            >
                                {HANDLES.map(({ mode, style, cursor }) => (
                                    <div
                                        key={mode}
                                        data-crop-handle={mode}
                                        className="absolute h-3 w-3 rounded-sm border-2 border-black bg-white"
                                        style={{
                                            ...style,
                                            cursor,
                                            transform: "translate(-50%, -50%)",
                                            touchAction: "none",
                                        }}
                                        onPointerDown={startDrag(mode)}
                                    />
                                ))}
                            </div>
                        )}
                    </div>
                )}
                {!blobUrl && !error && (
                    <p className="text-sm text-neutral-600">Loading…</p>
                )}
                <div className="mt-4 flex justify-end gap-2">
                    <button
                        type="button"
                        className="rounded-md border border-black bg-white px-3 py-1.5 text-sm hover:bg-neutral-200"
                        onClick={onCancel}
                        disabled={busy}
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        className="rounded-md bg-black px-3 py-1.5 text-sm text-white hover:bg-neutral-800 disabled:opacity-50"
                        onClick={apply}
                        disabled={busy || !box}
                    >
                        {busy ? "Cropping…" : "Crop"}
                    </button>
                </div>
            </div>
        </div>
    );
}
