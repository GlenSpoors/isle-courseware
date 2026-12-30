import { deleteMedia, sealMedia } from "@/services/medialit";

export interface CarouselItem {
    mediaId: string;
    kind: "image" | "video";
    // Permanent address, filled in when the carousel is saved.
    file?: string;
    thumbnail?: string;
    caption?: string;
    // For art: what the piece is called, and a few words about it.
    title?: string;
    description?: string;
    alt?: string;
    sealed?: boolean;
}

const idsOf = (content: unknown): string[] =>
    (((content as { items?: CarouselItem[] })?.items ?? []) as CarouselItem[])
        .map((item) => item.mediaId)
        .filter(Boolean);

/**
 * Prepares a carousel for saving: pictures just uploaded are sealed (made permanent)
 * and given their permanent address, and files taken out since last time are deleted.
 * `previous` is the saved content before this change.
 */
export async function prepareCarouselContent(
    contentJson: string,
    previous?: unknown,
): Promise<{ items: CarouselItem[] }> {
    const parsed = contentJson ? JSON.parse(contentJson) : {};
    const items: CarouselItem[] = Array.isArray(parsed?.items)
        ? parsed.items
        : [];

    // The editor may send items it has not seen sealed yet: trust what is already saved.
    const saved = new Map<string, CarouselItem>(
        (((previous as { items?: CarouselItem[] })?.items ??
            []) as CarouselItem[]).map((item) => [item.mediaId, item]),
    );

    const next: CarouselItem[] = [];
    for (const item of items) {
        if (!item?.mediaId) continue;
        const before = saved.get(item.mediaId);
        if (before?.sealed) {
            item.file = before.file;
            item.thumbnail = before.thumbnail;
            item.sealed = true;
        } else if (!item.sealed) {
            const media = await sealMedia(item.mediaId);
            if (media) {
                item.file = media.file ?? item.file;
                item.thumbnail = media.thumbnail ?? item.thumbnail;
                item.sealed = true;
            }
        }
        next.push(item);
    }

    const keep = new Set(next.map((item) => item.mediaId));
    for (const id of idsOf(previous)) {
        if (!keep.has(id)) {
            await deleteMedia(id).catch(() => undefined);
        }
    }

    return { items: next };
}

/** Deletes every file of a carousel (when the lesson is deleted). */
export async function deleteCarouselMedia(content: unknown) {
    for (const id of idsOf(content)) {
        await deleteMedia(id).catch(() => undefined);
    }
}
