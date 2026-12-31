/** Everything made to be read, watched, heard, played or downloaded (an album, a book, a game…) is media, and what it holds are its items. A course has lessons. */
export const isMediaProduct = (product: { type?: string; kind?: string } | null | undefined): boolean => {
    if (!product) return false;
    if (product.kind) return product.kind !== "course";
    return String(product.type ?? "").toLowerCase() === "media";
};

/** Where a product opens: /media/… for media, /course/… for a course; with `item`, the page of one of its items or lessons. */
export const productPath = (
    product: { type?: string; kind?: string; slug?: string; courseId?: string; id?: string } | null | undefined,
    item?: string,
): string =>
    `/${isMediaProduct(product) ? "media" : "course"}/${product?.slug}/${product?.courseId ?? product?.id}${item ? `/${item}` : ""}`;
