"use client";

import React from "react";
import CarouselViewer from "@components/public/lesson-viewer/carousel-viewer";
import { configFor, kindOf } from "@/lib/product-kinds";
import type { ProductDetails } from "@/lib/product-details";

const ORDER = [
    "by",
    "publisher",
    "year",
    "isbn",
    "pages",
    "language",
    "genre",
] as const;

/**
 * The facts of a book, album, piece of art, game or program: a list of who/when/
 * where, the notes, and the extra pictures. Nothing shows if none are filled in.
 */
export default function ProductAbout({
    product,
}: {
    product: { kind?: string; type?: string; details?: ProductDetails | null };
}) {
    const config = configFor(kindOf(product));
    const details = product.details;
    if (!config || !details) return null;

    const facts = ORDER.filter(
        (field) => config.facts[field] && details[field],
    );
    const photos = (details.photos?.items ?? []).filter((item) => item.file);
    if (!facts.length && !details.notes && !photos.length) return null;

    return (
        <section className="space-y-4" data-testid="product-about">
            {facts.length > 0 && (
                <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
                    {facts.map((field) => (
                        <React.Fragment key={field}>
                            <dt className="text-muted-foreground">
                                {config.facts[field]}
                            </dt>
                            <dd>{details[field]}</dd>
                        </React.Fragment>
                    ))}
                </dl>
            )}
            {photos.length > 0 && (
                <CarouselViewer content={{ items: photos }} />
            )}
            {details.notes && (
                <div>
                    <h2 className="mb-1 text-base font-semibold">
                        {config.notesLabel}
                    </h2>
                    <p className="whitespace-pre-wrap text-sm">
                        {details.notes}
                    </p>
                </div>
            )}
        </section>
    );
}
