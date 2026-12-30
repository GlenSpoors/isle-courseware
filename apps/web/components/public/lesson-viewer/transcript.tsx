"use client";

import { useMemo, useRef, useState } from "react";

// "1:05 text", "01:05:09 text" or "[1:05] text" at the start of a line.
const STAMP = /^\s*\[?(\d{1,2}(?::\d{2}){1,2})\]?\s+(.*)$/;

function toSeconds(stamp: string) {
    return stamp
        .split(":")
        .map(Number)
        .reduce((total, part) => total * 60 + part, 0);
}

/**
 * A transcript under a video or audio. Lines that begin with a time jump the player to
 * that time when clicked; there is a search box, and the whole thing can be folded away.
 * Hidden when the lesson has no transcript.
 */
export default function Transcript({
    text,
    mediaSelector,
    label = "Transcript",
}: {
    text?: string;
    mediaSelector: "video" | "audio";
    // "Lyrics" for a song.
    label?: string;
}) {
    const [open, setOpen] = useState(true);
    const [find, setFind] = useState("");
    const root = useRef<HTMLDivElement>(null);

    const lines = useMemo(
        () =>
            (text ?? "")
                .split(/\r?\n/)
                .map((raw) => raw.trim())
                .filter(Boolean)
                .map((raw) => {
                    const match = STAMP.exec(raw);
                    return match
                        ? { stamp: match[1], at: toSeconds(match[1]), text: match[2] }
                        : { stamp: "", at: null as number | null, text: raw };
                }),
        [text],
    );

    if (!lines.length) return null;

    const needle = find.trim().toLowerCase();
    const shown = needle
        ? lines.filter((line) => line.text.toLowerCase().includes(needle))
        : lines;

    const seek = (at: number) => {
        const player = root.current?.parentElement?.querySelector(
            mediaSelector,
        ) as HTMLMediaElement | null;
        if (!player) return;
        player.currentTime = at;
        void player.play().catch(() => undefined);
        player.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };

    return (
        <div ref={root} className="mt-3 rounded-md border border-foreground" data-testid="transcript">
            <div className="flex items-center gap-2 border-b border-foreground p-2">
                <button
                    type="button"
                    className="min-h-6 text-sm font-semibold"
                    aria-expanded={open}
                    onClick={() => setOpen(!open)}
                >
                    {open ? "▾" : "▸"} {label}
                </button>
                {open && (
                    <input
                        type="search"
                        value={find}
                        onChange={(e) => setFind(e.target.value)}
                        placeholder={`Search the ${label.toLowerCase()}`}
                        aria-label={`Search the ${label.toLowerCase()}`}
                        className="ml-auto w-48 min-w-0 rounded-md border border-foreground bg-background px-2 py-1 text-xs text-foreground placeholder:text-muted-foreground"
                    />
                )}
            </div>
            {open && (
                <div className="max-h-72 space-y-1 overflow-y-auto p-2 text-sm">
                    {shown.length === 0 && (
                        <p className="text-muted-foreground">Nothing matches.</p>
                    )}
                    {shown.map((line, index) => (
                        <p key={index} className="flex gap-2">
                            {line.at !== null ? (
                                <button
                                    type="button"
                                    onClick={() => seek(line.at as number)}
                                    className="w-14 shrink-0 text-left font-mono text-xs underline"
                                >
                                    {line.stamp}
                                </button>
                            ) : null}
                            <span>{line.text}</span>
                        </p>
                    ))}
                </div>
            )}
        </div>
    );
}
