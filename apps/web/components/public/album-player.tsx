"use client";

import { DATE_LOCALE } from "@courselit/utils";
import React, { useEffect, useRef, useState } from "react";
import { pickedNow, shuffled } from "@/lib/shuffle-order";

/**
 * The album player, cover on the
 * left; title, artist, previous / play / next and a seek bar beside it; the numbered track list below with a
 * round play button on each row. The two share names and layout (`pl-*`, `trk-*`) so they stay alike: if one
 * changes, change the other (editor/render.js, R.player and SITE_CSS).
 */
export interface PlayerTrack {
    id: string;
    title: string;
}

const fmt = (sec: number) => {
    sec = Math.floor(Number.isFinite(sec) ? sec : 0);
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
};

export default function AlbumPlayer({
    title,
    artist,
    year,
    cover,
    tracks,
    current,
    onSelect,
    audioSrc,
    audioId,
    autoPlay,
    downloadable,
    onHeard,
    plays,
    embed,
    error,
}: {
    title: string;
    artist?: string;
    year?: string;
    cover?: string;
    tracks: PlayerTrack[];
    current: number;
    /** Go to a track; `play` false = only show it, ready to play. */
    onSelect: (index: number, play?: boolean) => void;
    /** Address of the current track's audio (empty while loading or for an embedded track). */
    audioSrc?: string;
    audioId?: string;
    autoPlay: boolean;
    downloadable?: boolean;
    /** Called as the sound goes on (use-play-counter.ts). */
    onHeard?: (el: HTMLAudioElement) => void;
    /** Plays of each track, for the person who made it only. */
    plays?: Record<string, { all: number }>;
    /** Shown instead of the controls when the current track is an embed (Bandcamp, YouTube…). */
    embed?: React.ReactNode;
    error?: string;
}) {
    const audio = useRef<HTMLAudioElement>(null);
    const [playing, setPlaying] = useState(false);
    const [time, setTime] = useState(0);
    const [length, setLength] = useState(0);
    const [lengths, setLengths] = useState<Record<string, number>>({});
    // The order when shuffled (track numbers), or null: the album's own order.
    const [order, setOrder] = useState<number[] | null>(null);
    const started = useRef(false);

    useEffect(() => {
        const el = audio.current;
        if (!el || !audioSrc) return;
        setTime(0);
        setLength(0);
        if (autoPlay) el.play().catch(() => setPlaying(false));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [audioSrc]);

    const toggle = () => {
        const el = audio.current;
        if (!el) return;
        if (el.paused) el.play().catch(() => {});
        else el.pause();
    };
    const step = (by: number) => {
        const line = order ?? tracks.map((_, i) => i);
        const next = line[line.indexOf(current) + by];
        if (next !== undefined) onSelect(next);
    };
    const pick = (index: number) => {
        if (order) setOrder(pickedNow(order, current, index));
        onSelect(index);
    };
    const shuffle = () => {
        if (order) return setOrder(null);
        // Something has been played: it stays, and the rest follow in a new order. Otherwise any track may come first.
        const next = shuffled(tracks.length, started.current ? current : undefined);
        setOrder(next);
        if (next[0] !== current) onSelect(next[0], false);
    };
    const meta = [artist, year].filter(Boolean).join(" · ");
    const now = tracks[current];

    return (
        <div className="wp" data-testid="album-player">
            <style>{CSS}</style>
            <div className="wp-cover">
                {cover ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cover} alt={`${title} cover`} />
                ) : (
                    <div className="wp-cover-empty">Album cover</div>
                )}
            </div>
            <div className="wp-main">
                <h2 className="wp-title">{title}</h2>
                {meta && <p className="wp-meta">{meta}</p>}
                {error && <p className="wp-error">{error}</p>}
                {embed ? (
                    <>
                        <div className="wp-embed">{embed}</div>
                        {tracks.length > 1 && (
                            <div className="wp-controls">
                                <button type="button" className="wp-btn" aria-label="Previous" onClick={() => step(-1)}>
                                    ⏮
                                </button>
                                <button type="button" className="wp-btn" aria-label="Next" onClick={() => step(1)}>
                                    ⏭
                                </button>
                                <ShuffleButton on={Boolean(order)} onClick={shuffle} />
                            </div>
                        )}
                    </>
                ) : (
                    <div className="wp-controls">
                        <button
                            type="button"
                            className="wp-btn"
                            aria-label="Previous"
                            onClick={() => step(-1)}
                        >
                            ⏮
                        </button>
                        <button
                            type="button"
                            className="wp-btn wp-toggle"
                            aria-label={playing ? "Pause" : "Play"}
                            onClick={toggle}
                        >
                            {playing ? "⏸" : "▶"}
                        </button>
                        <button
                            type="button"
                            className="wp-btn"
                            aria-label="Next"
                            onClick={() => step(1)}
                        >
                            ⏭
                        </button>
                        {tracks.length > 1 && <ShuffleButton on={Boolean(order)} onClick={shuffle} />}
                        <span className="wp-now">{now?.title}</span>
                        <input
                            className="wp-seek"
                            type="range"
                            min={0}
                            max={1000}
                            value={length ? Math.round((time / length) * 1000) : 0}
                            aria-label="Seek"
                            onChange={(e) => {
                                const el = audio.current;
                                if (el && length) {
                                    el.currentTime = (Number(e.target.value) / 1000) * length;
                                }
                            }}
                        />
                        <span className="wp-time">
                            {fmt(time)}
                            {length ? ` / ${fmt(length)}` : ""}
                        </span>
                    </div>
                )}
                <ol className="wp-tracks" aria-label="Tracks">
                    {tracks.map((t, i) => (
                        <li key={t.id} className={`wp-trk${i === current ? " on" : ""}`}>
                            <button
                                type="button"
                                className="wp-trk-play"
                                aria-label={`Play ${t.title}`}
                                aria-current={i === current}
                                onClick={() =>
                                    i === current && !embed ? toggle() : pick(i)
                                }
                            >
                                {i === current && playing ? "⏸" : i + 1}
                            </button>
                            <span className="wp-trk-title">{t.title || "Untitled"}</span>
                            <span className="wp-trk-time">
                                {plays && (
                                    <span className="wp-plays" data-testid="track-plays">
                                        {(plays[t.id]?.all ?? 0).toLocaleString(DATE_LOCALE)}
                                        {plays[t.id]?.all === 1 ? " play" : " plays"}
                                    </span>
                                )}
                                {lengths[t.id] ? fmt(lengths[t.id]) : ""}
                            </span>
                        </li>
                    ))}
                </ol>
                {audioSrc && !embed && (
                    <audio
                        key={audioId}
                        ref={audio}
                        src={audioSrc}
                        preload="metadata"
                        controlsList={downloadable ? undefined : "nodownload"}
                        onContextMenu={downloadable ? undefined : (e) => e.preventDefault()}
                        onPlay={() => {
                            started.current = true;
                            setPlaying(true);
                        }}
                        onPause={() => setPlaying(false)}
                        onTimeUpdate={(e) => {
                            setTime(e.currentTarget.currentTime);
                            onHeard?.(e.currentTarget);
                        }}
                        onLoadedMetadata={(e) => {
                            const d = e.currentTarget.duration;
                            setLength(d);
                            if (now) setLengths((l) => ({ ...l, [now.id]: d }));
                        }}
                        onEnded={() => {
                            setPlaying(false);
                            step(1);
                        }}
                    />
                )}
            </div>
        </div>
    );
}

function ShuffleButton({ on, onClick }: { on: boolean; onClick: () => void }) {
    return (
        <button
            type="button"
            className={`wp-btn wp-shuffle${on ? " on" : ""}`}
            aria-label="Shuffle"
            aria-pressed={on}
            title={on ? "Shuffle is on" : "Shuffle"}
            onClick={onClick}
        >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
            </svg>
        </button>
    );
}

// Drawn from the site's theme colours.
const CSS = `
.wp{display:grid;grid-template-columns:minmax(150px,260px) 1fr;gap:28px;align-items:start;background:var(--wp-panel,hsl(var(--muted)/.5));border-radius:10px;padding:24px}
.wp-cover img{width:100%;height:auto;display:block;border-radius:4px}
.wp-cover-empty{aspect-ratio:1;display:flex;align-items:center;justify-content:center;border:2px dashed currentColor;opacity:.4;border-radius:8px;font-size:14px}
.wp-title{font-size:1.5rem;font-weight:600;margin:0 0 .25em;line-height:1.2}
.wp-meta{margin:0 0 .8em;color:hsl(var(--muted-foreground))}
.wp-error{color:#b91c1c;font-size:.9rem}
.wp-controls{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:.4em 0 1em}
.wp-btn{background:none;border:0;color:inherit;font-size:20px;cursor:pointer;padding:2px 6px;line-height:1}
.wp-toggle{width:44px;height:44px;border-radius:50%;border:1px solid currentColor;font-size:16px;padding:0}
.wp-shuffle{display:inline-flex;padding:6px;border-radius:6px;border:1px solid transparent;opacity:.65}
.wp-shuffle.on{opacity:1;border-color:currentColor;background:hsl(var(--foreground)/.12)}
.wp-trk-time{display:flex;justify-content:flex-end;gap:12px}
.wp-now{flex:1 1 140px;font-weight:600;min-width:0}
.wp-seek{flex:2 1 160px;min-height:24px;accent-color:hsl(var(--primary))}
.wp-time{font-size:.85rem;color:hsl(var(--muted-foreground));font-variant-numeric:tabular-nums}
.wp-tracks{list-style:none;margin:0;padding:0}
.wp-trk{display:grid;grid-template-columns:36px 1fr auto;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid hsl(var(--border))}
.wp-trk-play{width:30px;height:30px;border-radius:50%;border:1px solid hsl(var(--border));background:none;color:inherit;cursor:pointer;font-size:12px}
.wp-trk.on .wp-trk-play{background:hsl(var(--primary));border-color:hsl(var(--primary));color:hsl(var(--primary-foreground))}
.wp-trk.on .wp-trk-title{color:color-mix(in srgb,hsl(var(--primary)) 45%,hsl(var(--foreground)));font-weight:600}
.wp-trk-time{font-size:.85rem;color:hsl(var(--muted-foreground))}
@media (max-width:680px){.wp{grid-template-columns:1fr}}
`;
