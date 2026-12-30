"use client";

import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";

const KEY = "isle-card-size";
// The slider runs from the S size to the L size .
const SMALL = 160;
const LARGE = 300;
const MIN = SMALL;
const MAX = LARGE;
// About two thirds of the old three-column cards.
export const DEFAULT_CARD_SIZE = 220;

function readSize(): number {
    try {
        const raw = window.localStorage.getItem(KEY);
        const stored = Number(raw);
        // A size saved before the range changed is brought inside it.
        if (raw && stored > 0) return Math.min(MAX, Math.max(MIN, stored));
    } catch {
        /* no storage: use the default */
    }
    return DEFAULT_CARD_SIZE;
}

/** The card width the visitor chose (kept in this browser), shared by every list. */
export function useCardSize(): [number, (size: number) => void] {
    const [size, setSize] = useState(DEFAULT_CARD_SIZE);
    useEffect(() => {
        setSize(readSize());
        const onChange = () => setSize(readSize());
        window.addEventListener("isle-card-size", onChange);
        return () => window.removeEventListener("isle-card-size", onChange);
    }, []);
    const update = (next: number) => {
        setSize(next);
        try {
            window.localStorage.setItem(KEY, String(next));
        } catch {
            /* ignore */
        }
        window.dispatchEvent(new Event("isle-card-size"));
    };
    return [size, update];
}

/** A small "Card size" slider with three quick sizes. */
export function CardSizeControl({ className = "" }: { className?: string }) {
    const [size, setSize] = useCardSize();
    const presets = [
        { label: "S", value: SMALL },
        { label: "M", value: DEFAULT_CARD_SIZE },
        { label: "L", value: LARGE },
    ];
    return (
        <div
            className={`flex items-center gap-2 text-xs text-muted-foreground ${className}`}
        >
            <span>Card size</span>
            <input
                type="range"
                min={MIN}
                max={MAX}
                step={10}
                value={size}
                onChange={(e) => setSize(Number(e.target.value))}
                aria-label="Card size"
                className="h-6 w-28 accent-black"
            />
            {presets.map((preset) => (
                <button
                    key={preset.label}
                    type="button"
                    onClick={() => setSize(preset.value)}
                    className={`h-6 w-6 rounded border border-black text-xs ${Math.abs(size - preset.value) < 10 ? "bg-black text-white" : "bg-white text-black hover:bg-neutral-200"}`}
                    aria-label={`Card size ${preset.label}`}
                >
                    {preset.label}
                </button>
            ))}
        </div>
    );
}

/**
 * Cards laid out as many columns as fit at the chosen size, every row as tall as the tallest card so all cards are the same size
 * (each card fills its cell). The titles and profile names in the cards (their h4 and h5) scale with the size: normal body text
 * (16px) at the smallest and the theme's own size at the largest; a long title (inside `[data-long]`) a step smaller.
 */
export function CardGrid({ children }: { children: ReactNode }) {
    const [size] = useCardSize();
    const ref = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        const t = Math.min(1, Math.max(0, (size - MIN) / (MAX - MIN)));
        ref.current?.querySelectorAll<HTMLElement>("h4, h5").forEach((el) => {
            el.style.fontSize = "";
            const own = parseFloat(window.getComputedStyle(el).fontSize);
            let next = own > 16 ? 16 + (own - 16) * t : own;
            if (el.closest("[data-long]")) next = Math.max(14, next * 0.88);
            if (next !== own) el.style.fontSize = `${next.toFixed(1)}px`;
        });
    });
    return (
        <div
            ref={ref}
            // On a phone the cards share the whole width; on wider screens each keeps the chosen size.
            className="grid auto-rows-fr justify-start gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,var(--card)),1fr))] sm:[grid-template-columns:repeat(auto-fill,minmax(min(100%,var(--card)),var(--card)))]"
            style={{ "--card": `${size}px` } as React.CSSProperties}
        >
            {children}
        </div>
    );
}
