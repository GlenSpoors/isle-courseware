import { roundMoney } from "@courselit/utils";
import { deleteCarouselMedia, prepareCarouselContent } from "@/lib/carousel";
import type { CarouselItem } from "@/lib/carousel";
import { businessTimeZone } from "@courselit/common-logic";
import { cleanProof, type ProofDetails } from "@/lib/proof";
import { LOOK_ROLES, cleanLookValues, type LookPicture, type ProductLook } from "@/lib/product-look";
import { MAX_VARIANTS, allCombinations, parseChoice, type Variant } from "@/lib/product-variants";

/**
 * Facts about a book, album, piece of art, game or program, shown on the
 * product's "About" page. The cover is the product's featured picture; the
 * description is the blurb.
 */
export interface ProductDetails {
    // Author, artist or developer.
    by?: string;
    // Publisher or record label.
    publisher?: string;
    year?: string;
    isbn?: string;
    pages?: string;
    language?: string;
    // Genre, medium or platform.
    genre?: string;
    // Liner notes and credits, or "about the work". Plain text.
    notes?: string;
    // Albums: offer the whole album as one download (a folder named after the album). Off unless chosen.
    allowAlbumDownload?: boolean;
    // A public calendar of the live sessions that anyone can subscribe to. Off unless chosen.
    publicCalendar?: boolean;
    // Where else it can be bought or found (Redbubble, a bookshop, Steam…).
    sources?: { label: string; url: string }[];
    // A physical item that is printed or made and posted (stock, shipping, making time). Off unless chosen.
    physical?: PhysicalDetails;
    // Leave the "About this …" page out of this product's menu (shown unless this is true).
    hideAbout?: boolean;
    // Only sold elsewhere: nothing to buy here, the page just lists the sources.
    externalOnly?: boolean;
    // More pictures: back cover, album photos, behind the scenes.
    photos?: { items: CarouselItem[] };
    // Background, headings and decoration (see lib/product-look.ts). Saved on its own, so other saves keep it.
    look?: ProductLook;
    // The picture on the product's own page, when it should differ from the featured picture the shop and cards show.
    // Saved on its own ({ onlyPageCover: true, pageCover }), so other saves keep it.
    pageCover?: PageCover;
}

export interface PageCover {
    mediaId: string;
    file: string;
    thumbnail?: string;
    caption?: string;
    originalFileName?: string;
}

/** A page picture as chosen in the media library: only its public address and names are kept. */
export function cleanPageCover(raw: any): PageCover | undefined {
    const file = String(raw?.file ?? "").trim();
    const mediaId = String(raw?.mediaId ?? "").trim().slice(0, 100);
    if (!mediaId || !/^(https?:\/\/|\/(?!\/))/i.test(file)) return undefined;
    const cover: PageCover = { mediaId, file: file.slice(0, 1000) };
    const thumbnail = String(raw?.thumbnail ?? "").trim();
    if (/^(https?:\/\/|\/(?!\/))/i.test(thumbnail)) cover.thumbnail = thumbnail.slice(0, 1000);
    if (raw?.caption) cover.caption = String(raw.caption).slice(0, 300);
    if (raw?.originalFileName) cover.originalFileName = String(raw.originalFileName).slice(0, 200);
    return cover;
}

/** Cleans a look for saving: its pictures are sealed and ones taken out are deleted. Undefined if nothing is set. */
async function prepareLook(raw: any, previous?: ProductLook): Promise<ProductLook | undefined> {
    const look = cleanLookValues(raw);
    const items: LookPicture[] = LOOK_ROLES.flatMap((role) => {
        const item = (Array.isArray(raw?.pictures?.items) ? raw.pictures.items : []).find((x: any) => x?.role === role && x?.mediaId);
        return item ? [{ ...item, role, kind: "image" as const }] : [];
    });
    const pictures = await prepareCarouselContent(JSON.stringify({ items }), previous?.pictures);
    if (pictures.items.length) look.pictures = pictures as ProductLook["pictures"];
    return Object.keys(look).length ? look : undefined;
}

/** A choice the buyer makes at checkout for a physical item: a dedication, signed or not, a size. Up to 6. */
export interface ProductOption {
    label: string;
    kind: "text" | "choice" | "yesno";
    // For kind "choice": the answers on offer (2 to 12).
    choices?: string[];
    // What each choice adds to the price (same order as choices); absent = nothing.
    extras?: number[];
    // For "yes or no" (added for Yes) and typed answers (added when filled in).
    extra?: number;
    required: boolean;
}

export interface PhysicalDetails {
    enabled: boolean;
    // Copies in stock; null = not counted (made to order).
    stock: number | null;
    // Postage within the business's own country (whichever it is, despite the name), and to the rest of the world (null = home only).
    shipAu: number;
    shipWorld: number | null;
    // e.g. "Ships in 2-3 weeks".
    makingTime: string;
    // Who prints or makes it (a print partner), the print file's address, and size, paper and other details for the job sheet.
    partnerId?: string;
    printFile?: string;
    spec?: string;
    // Proof approval: nothing tracked is sold until its proof is approved and it is put on sale (see lib/proof.ts).
    proof?: ProofDetails;
    // What the buyer chooses at checkout (see ProductOption); the answers go on the order and its job sheet.
    options?: ProductOption[];
    // Stock counted for each combination of the "pick one" options (sizes, colours); replaces `stock` when present.
    variants?: Variant[];
}

/** Details as the public may see them: the printer, print file, spec and proof are the owner's business. */
export function redactPrinting<T extends { physical?: any } | null | undefined>(details: T): T {
    if (!details || !(details as any).physical) return details;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { partnerId, printFile, spec, proof, ...rest } = (details as any).physical;
    return { ...(details as any), physical: rest };
}

const money = (value: unknown, allowNull = false): number | null => {
    if (value === null || value === undefined || value === "") return allowNull ? null : 0;
    const n = roundMoney(Number(value));
    return Number.isFinite(n) && n >= 0 && n <= 1000 ? n : allowNull ? null : 0;
};

const TEXT_FIELDS = [
    "by",
    "publisher",
    "year",
    "isbn",
    "pages",
    "language",
    "genre",
] as const;

/** Cleans product details for saving; extra pictures are sealed and old ones removed. */
export async function prepareProductDetails(
    detailsJson: string,
    previous?: unknown,
): Promise<ProductDetails> {
    const parsed = detailsJson ? JSON.parse(detailsJson) : {};
    const before = (previous ?? {}) as ProductDetails;
    if (parsed?.onlyLook === true) {
        const { look: was, ...rest } = before;
        const look = await prepareLook(parsed.look, was);
        return look ? { ...rest, look } : rest;
    }
    if (parsed?.onlyPageCover === true) {
        const { pageCover: _was, ...rest } = before;
        const pageCover = cleanPageCover(parsed.pageCover);
        return pageCover ? { ...rest, pageCover } : rest;
    }
    const next: ProductDetails = {};
    if (before.look) next.look = before.look;
    if (before.pageCover) next.pageCover = before.pageCover;
    for (const field of TEXT_FIELDS) {
        next[field] = String(parsed?.[field] ?? "").slice(0, 200);
    }
    next.notes = String(parsed?.notes ?? "").slice(0, 20000);
    next.allowAlbumDownload = parsed?.allowAlbumDownload === true;
    next.publicCalendar = parsed?.publicCalendar === true;
    next.externalOnly = parsed?.externalOnly === true;
    const physical = parsed?.physical;
    if (physical && physical.enabled === true) {
        const stock = physical.stock === null || physical.stock === undefined || physical.stock === "" ? null : Math.max(0, Math.floor(Number(physical.stock)));
        next.physical = {
            enabled: true,
            stock: stock !== null && Number.isFinite(stock) ? stock : null,
            shipAu: money(physical.shipAu) as number,
            shipWorld: money(physical.shipWorld, true),
            makingTime: String(physical.makingTime ?? "").trim().slice(0, 100),
        };
        const partnerId = String(physical.partnerId ?? "").trim().slice(0, 60);
        const printFile = String(physical.printFile ?? "").trim().slice(0, 500);
        if (partnerId) next.physical.partnerId = partnerId;
        if (printFile && /^https?:\/\//i.test(printFile)) next.physical.printFile = printFile;
        const spec = String(physical.spec ?? "").trim().slice(0, 1000);
        if (spec) next.physical.spec = spec;
        const was = before.physical;
        const setupChanged = (was?.partnerId ?? "") !== (next.physical.partnerId ?? "") || (was?.printFile ?? "") !== (next.physical.printFile ?? "");
        const proof = cleanProof(physical.proof, was?.proof, setupChanged, businessTimeZone());
        if (proof) next.physical.proof = proof;
        const options: ProductOption[] = [];
        for (const raw of (Array.isArray(physical.options) ? physical.options : []).slice(0, 6)) {
            const label = String(raw?.label ?? "").trim().slice(0, 60);
            if (!label) continue;
            const kind = ["text", "choice", "yesno"].includes(raw?.kind) ? raw.kind : "text";
            const option: ProductOption = { label, kind, required: raw?.required === true };
            if (kind === "choice") {
                // From the editor's box ("S, M, XL (+3)") or already split, with the extras alongside.
                const typed: string[] = Array.isArray(raw.choices)
                    ? raw.choices.map((c: unknown, i: number) => (raw.extras?.[i] ? `${c} (+${raw.extras[i]})` : String(c)))
                    : String(raw.choices ?? "").split(",");
                const seen = new Map<string, number>();
                for (const text of typed) {
                    const { name, extra } = parseChoice(text);
                    const short = name.slice(0, 40);
                    if (short && !seen.has(short) && seen.size < 12) seen.set(short, Math.min(1000, extra));
                }
                if (seen.size < 2) throw new Error(`"${label}" needs at least two choices, separated by commas.`);
                option.choices = Array.from(seen.keys());
                if (Array.from(seen.values()).some(Boolean)) option.extras = Array.from(seen.values());
            } else {
                const extra = money(raw?.extra, true);
                if (extra) option.extra = extra;
            }
            options.push(option);
        }
        if (options.length) next.physical.options = options;
        if (Array.isArray(physical.variants) && physical.variants.length) {
            const combos = allCombinations(options);
            if (!combos.length) throw new Error(`Stock by combination needs at least one "pick one" option, and at most ${MAX_VARIANTS} combinations.`);
            // One entry per combination of the current choices, keeping the counts typed for those that still exist.
            next.physical.variants = combos.map((values) => {
                const typed = physical.variants.find((v: any) => Array.isArray(v?.values) && v.values.length === values.length && v.values.every((x: unknown, i: number) => x === values[i]));
                const n = typed?.stock;
                return { values, stock: n === null || n === undefined || n === "" || !Number.isFinite(Number(n)) ? null : Math.max(0, Math.floor(Number(n))) };
            });
        }
    }
    next.hideAbout = parsed?.hideAbout === true;
    next.sources = (Array.isArray(parsed?.sources) ? parsed.sources : [])
        .map((source: any) => ({
            label: String(source?.label ?? "").trim().slice(0, 60),
            url: String(source?.url ?? "").trim().slice(0, 500),
        }))
        .filter(
            (source: { label: string; url: string }) =>
                source.label && /^https?:\/\//i.test(source.url),
        )
        .slice(0, 12);
    next.photos = await prepareCarouselContent(
        JSON.stringify({ items: parsed?.photos?.items ?? [] }),
        before.photos,
    );
    return next;
}

/** Deletes the extra pictures of a product (when the product is deleted). */
export async function deleteProductDetailsMedia(details: unknown) {
    await deleteCarouselMedia((details as ProductDetails | undefined)?.photos);
    await deleteCarouselMedia((details as ProductDetails | undefined)?.look?.pictures);
}
