"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Maximize2, X } from "lucide-react";
import type { CarouselItem } from "@/lib/carousel";

/**
 * Pictures and short videos shown one at a time, with arrows, dots and the arrow keys.
 */
export default function CarouselViewer({
    content,
}: {
    content: { items?: CarouselItem[] };
}) {
    const items = (content?.items ?? []).filter((item) => item.file);
    const [index, setIndex] = useState(0);
    // The picture shown large over the page.
    const [enlarged, setEnlarged] = useState(false);

    const go = useCallback(
        (by: number) =>
            setIndex((current) => (current + by + items.length) % items.length),
        [items.length],
    );

    useEffect(() => {
        setIndex((current) => Math.min(current, Math.max(items.length - 1, 0)));
    }, [items.length]);

    useEffect(() => {
        if (!enlarged) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") setEnlarged(false);
            if (event.key === "ArrowLeft") go(-1);
            if (event.key === "ArrowRight") go(1);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [enlarged, go]);

    if (items.length === 0) {
        return null;
    }
    const item = items[index];

    return (
        <figure
            className="mx-auto my-4"
            // A large square panel, as wide as the space allows without being taller than the window.
            style={{ maxWidth: "min(100%, 82vh)" }}
            data-testid="carousel"
            role="group"
            aria-roledescription="carousel"
            tabIndex={0}
            onKeyDown={(event) => {
                if (event.key === "ArrowLeft") go(-1);
                if (event.key === "ArrowRight") go(1);
            }}
        >
            <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-neutral-100">
                {item.kind === "video" ? (
                    <video
                        key={item.mediaId}
                        src={item.file}
                        controls
                        className="h-full w-full object-contain"
                    />
                ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                        key={item.mediaId}
                        src={item.file}
                        alt={item.alt || item.caption || ""}
                        className="h-full w-full cursor-zoom-in object-contain"
                        onClick={() => setEnlarged(true)}
                    />
                )}
                {item.kind !== "video" && (
                    <button
                        type="button"
                        aria-label="View larger"
                        className="absolute right-2 top-2 rounded-full border border-black bg-white p-2 text-black shadow hover:bg-neutral-200"
                        onClick={() => setEnlarged(true)}
                    >
                        <Maximize2 className="h-4 w-4" />
                    </button>
                )}
                {items.length > 1 && (
                    <>
                        <button
                            type="button"
                            aria-label="Previous slide"
                            className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full border border-black bg-white p-2 text-black shadow hover:bg-neutral-200"
                            onClick={() => go(-1)}
                        >
                            <ChevronLeft className="h-5 w-5" />
                        </button>
                        <button
                            type="button"
                            aria-label="Next slide"
                            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full border border-black bg-white p-2 text-black shadow hover:bg-neutral-200"
                            onClick={() => go(1)}
                        >
                            <ChevronRight className="h-5 w-5" />
                        </button>
                    </>
                )}
            </div>
            {(item.title || item.description) && (
                <div className="mt-3" data-testid="carousel-text">
                    {item.title && (
                        <p className="text-lg font-semibold">{item.title}</p>
                    )}
                    {item.description && (
                        <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                            {item.description}
                        </p>
                    )}
                </div>
            )}
            {(item.caption || items.length > 1) && (
                <figcaption className="mt-2 flex items-center justify-between gap-4 text-sm text-muted-foreground">
                    <span>{item.caption}</span>
                    {items.length > 1 && (
                        <span className="flex flex-wrap items-center justify-end">
                            {items.map((other, i) => (
                                <button
                                    key={other.mediaId}
                                    type="button"
                                    aria-label={`Go to slide ${i + 1}`}
                                    aria-current={i === index}
                                    className="flex h-6 w-6 items-center justify-center"
                                    onClick={() => setIndex(i)}
                                >
                                    <span
                                        className={`h-2.5 w-2.5 rounded-full border border-black ${i === index ? "bg-black" : "bg-white"}`}
                                    />
                                </button>
                            ))}
                        </span>
                    )}
                </figcaption>
            )}
            {enlarged && item.kind !== "video" && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label="Picture"
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
                    onClick={() => setEnlarged(false)}
                >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                        src={item.file}
                        alt={item.alt || item.caption || ""}
                        className="max-h-full max-w-full object-contain"
                    />
                    {(item.title || item.description || item.caption) && (
                        <div className="absolute bottom-4 left-1/2 max-w-[90%] -translate-x-1/2 rounded bg-black/70 px-3 py-2 text-center text-sm text-white">
                            {item.title && (
                                <p className="font-semibold">{item.title}</p>
                            )}
                            {item.description && <p>{item.description}</p>}
                            {item.caption && !item.title && <p>{item.caption}</p>}
                        </div>
                    )}
                    <button
                        type="button"
                        aria-label="Close"
                        className="absolute right-4 top-4 rounded-full border border-black bg-white p-2 text-black hover:bg-neutral-200"
                        onClick={() => setEnlarged(false)}
                    >
                        <X className="h-5 w-5" />
                    </button>
                    {items.length > 1 && (
                        <>
                            <button
                                type="button"
                                aria-label="Previous picture"
                                className="absolute left-4 top-1/2 -translate-y-1/2 rounded-full border border-black bg-white p-2 text-black hover:bg-neutral-200"
                                onClick={(event) => {
                                    event.stopPropagation();
                                    go(-1);
                                }}
                            >
                                <ChevronLeft className="h-6 w-6" />
                            </button>
                            <button
                                type="button"
                                aria-label="Next picture"
                                className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full border border-black bg-white p-2 text-black hover:bg-neutral-200"
                                onClick={(event) => {
                                    event.stopPropagation();
                                    go(1);
                                }}
                            >
                                <ChevronRight className="h-6 w-6" />
                            </button>
                        </>
                    )}
                </div>
            )}
        </figure>
    );
}
