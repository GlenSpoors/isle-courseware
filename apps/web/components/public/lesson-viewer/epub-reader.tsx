"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";

const THEMES = {
    light: { body: { background: "#ffffff", color: "#111111" } },
    sepia: { body: { background: "#f4ecd8", color: "#5b4636" } },
    dark: { body: { background: "#1a1a1a", color: "#dddddd" } },
} as const;

type ThemeName = keyof typeof THEMES;

const store = {
    get(key: string): string | null {
        try {
            return window.localStorage.getItem(key);
        } catch {
            return null;
        }
    },
    set(key: string, value: string) {
        try {
            window.localStorage.setItem(key, value);
        } catch {
            /* no storage: the place is just not remembered */
        }
    },
};

/**
 * An e-book (EPUB) reader inside the page: page turning (buttons, arrow keys, swipe
 * on touch screens), a contents list, text size, light/sepia/dark, paged or scrolling,
 * a progress figure, and it remembers where you were.
 */
export default function EpubReader({
    lessonId,
    title,
    preview,
}: {
    lessonId: string;
    title: string;
    preview?: boolean;
}) {
    const holder = useRef<HTMLDivElement>(null);
    const rendition = useRef<any>(null);
    const book = useRef<any>(null);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);
    const [toc, setToc] = useState<{ label: string; href: string }[]>([]);
    const [percent, setPercent] = useState<number | null>(null);
    const [size, setSize] = useState(() => Number(store.get("epub:size")) || 100);
    const [theme, setTheme] = useState<ThemeName>(
        () => (store.get("epub:theme") as ThemeName) || "light",
    );
    const [scrolled, setScrolled] = useState(() => store.get("epub:flow") === "scrolled");
    const placeKey = `epub:place:${lessonId}`;

    // Open the book.
    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const response = await fetch(
                    `/api/ebook/${lessonId}${preview ? "?preview=true" : ""}`,
                    { credentials: "same-origin" },
                );
                if (!response.ok) {
                    throw new Error(
                        response.status === 403
                            ? "You need to own this to read it."
                            : response.status === 503
                              ? "Your copy can't be made just now. Please try again in a few minutes."
                              : "The book could not be opened.",
                    );
                }
                const data = await response.arrayBuffer();
                const ePub = (await import("epubjs")).default as any;
                if (cancelled || !holder.current) return;
                const opened = ePub(data);
                book.current = opened;
                const view = opened.renderTo(holder.current, {
                    width: "100%",
                    height: "100%",
                    flow: scrolled ? "scrolled-doc" : "paginated",
                    spread: "auto",
                    allowScriptedContent: false,
                });
                rendition.current = view;
                for (const [name, rules] of Object.entries(THEMES)) {
                    view.themes.register(name, rules);
                }
                view.themes.select(theme);
                view.themes.fontSize(`${size}%`);
                view.on("relocated", (location: any) => {
                    if (location?.start?.cfi) store.set(placeKey, location.start.cfi);
                    const total = opened.locations?.length?.();
                    if (total && location?.start?.cfi) {
                        const done = opened.locations.percentageFromCfi(location.start.cfi);
                        setPercent(Math.round(done * 100));
                    }
                });
                await view.display(store.get(placeKey) || undefined);
                opened.loaded.navigation.then((nav: any) => {
                    if (!cancelled) {
                        setToc(
                            (nav?.toc ?? []).map((item: any) => ({
                                label: String(item.label ?? "").trim(),
                                href: item.href,
                            })),
                        );
                    }
                });
                // Page positions, for the progress figure (done in the background).
                opened.ready
                    .then(() => opened.locations.generate(1200))
                    .then(() => {
                        const cfi = view.currentLocation?.()?.start?.cfi;
                        if (!cancelled && cfi) {
                            setPercent(
                                Math.round(opened.locations.percentageFromCfi(cfi) * 100),
                            );
                        }
                    })
                    .catch(() => undefined);
                if (!cancelled) setLoading(false);
            } catch (err: any) {
                if (!cancelled) {
                    setError(err.message || "The book could not be opened.");
                    setLoading(false);
                }
            }
        })();
        return () => {
            cancelled = true;
            try {
                rendition.current?.destroy?.();
                book.current?.destroy?.();
            } catch {
                /* already gone */
            }
            rendition.current = null;
            book.current = null;
        };
        // The book is opened once per item; later changes are applied below.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lessonId, scrolled]);

    useEffect(() => {
        rendition.current?.themes?.select(theme);
        store.set("epub:theme", theme);
    }, [theme]);

    useEffect(() => {
        rendition.current?.themes?.fontSize(`${size}%`);
        store.set("epub:size", String(size));
    }, [size]);

    const next = useCallback(() => void rendition.current?.next?.(), []);
    const prev = useCallback(() => void rendition.current?.prev?.(), []);

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "ArrowRight") next();
            if (event.key === "ArrowLeft") prev();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [next, prev]);

    const barShape =
        "flex h-8 items-center justify-center rounded border border-black px-2 text-sm";
    const barButton = `${barShape} bg-white text-black hover:bg-neutral-200`;
    // Its own colours: added to the others, the white background would win and hide the white words.
    const chosenButton = `${barShape} bg-black text-white`;

    return (
        <div className="space-y-2" data-testid="epub-reader">
            <div className="flex flex-wrap items-center gap-2">
                <select
                    aria-label="Contents"
                    className="h-8 max-w-[14rem] rounded border border-black bg-white px-2 text-sm"
                    value=""
                    disabled={!toc.length}
                    onChange={(event) =>
                        event.target.value &&
                        void rendition.current?.display?.(event.target.value)
                    }
                >
                    <option value="">Contents…</option>
                    {toc.map((item, index) => (
                        <option key={`${item.href}-${index}`} value={item.href}>
                            {item.label}
                        </option>
                    ))}
                </select>
                <button type="button" className={barButton} aria-label="Smaller text" onClick={() => setSize(Math.max(70, size - 10))}>
                    <Minus className="h-4 w-4" />A
                </button>
                <button type="button" className={barButton} aria-label="Larger text" onClick={() => setSize(Math.min(220, size + 10))}>
                    <Plus className="h-4 w-4" />A
                </button>
                {(Object.keys(THEMES) as ThemeName[]).map((name) => (
                    <button
                        key={name}
                        type="button"
                        aria-pressed={theme === name}
                        className={theme === name ? chosenButton : barButton}
                        onClick={() => setTheme(name)}
                    >
                        {name[0].toUpperCase() + name.slice(1)}
                    </button>
                ))}
                <button
                    type="button"
                    className={barButton}
                    aria-pressed={scrolled}
                    onClick={() => {
                        const flow = !scrolled;
                        store.set("epub:flow", flow ? "scrolled" : "paged");
                        setLoading(true);
                        setScrolled(flow);
                    }}
                >
                    {scrolled ? "Pages" : "Scroll"}
                </button>
                {percent !== null && (
                    <span className="ml-auto text-xs text-muted-foreground" data-testid="epub-progress">
                        {percent}%
                    </span>
                )}
            </div>

            <div
                className="relative h-[75vh] rounded border"
                style={{ background: THEMES[theme].body.background }}
            >
                {!scrolled && (
                    <>
                        <button type="button" aria-label="Previous page" className="absolute left-1 top-1/2 z-10 -translate-y-1/2 rounded-full border border-black bg-white p-2 text-black shadow hover:bg-neutral-200" onClick={prev}>
                            <ChevronLeft className="h-5 w-5" />
                        </button>
                        <button type="button" aria-label="Next page" className="absolute right-1 top-1/2 z-10 -translate-y-1/2 rounded-full border border-black bg-white p-2 text-black shadow hover:bg-neutral-200" onClick={next}>
                            <ChevronRight className="h-5 w-5" />
                        </button>
                    </>
                )}
                <div
                    ref={holder}
                    className={scrolled ? "h-full overflow-y-auto" : "mx-10 h-full"}
                    aria-label={title}
                />
                {loading && !error && (
                    <p className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
                        Opening the book…
                    </p>
                )}
                {error && (
                    <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-red-600">
                        {error}
                    </p>
                )}
            </div>
        </div>
    );
}
