/**
 * The product page's own picture (details.pageCover): saved on its own, kept by other saves, and only a library picture's
 * public address is accepted.
 */
jest.mock("@/lib/carousel", () => ({ deleteCarouselMedia: jest.fn(), prepareCarouselContent: jest.fn(async (x: any) => x) }));
jest.mock("@courselit/common-logic", () => ({ businessTimeZone: () => "UTC" }));

import { cleanPageCover, prepareProductDetails } from "../product-details";

describe("product page cover", () => {
    const pic = { mediaId: "m1", file: "https://files.example/p.webp", thumbnail: "https://files.example/t.webp", caption: "Cover", originalFileName: "p.png", extra: "dropped" };

    it("keeps only the picture's public facts", () => {
        expect(cleanPageCover(pic)).toEqual({ mediaId: "m1", file: "https://files.example/p.webp", thumbnail: "https://files.example/t.webp", caption: "Cover", originalFileName: "p.png" });
        expect(cleanPageCover({ mediaId: "m1", file: "javascript:alert(1)" })).toBeUndefined();
        expect(cleanPageCover({ mediaId: "m1", file: "//evil.example/p.webp" })).toBeUndefined();
        expect(cleanPageCover({ file: "https://files.example/p.webp" })).toBeUndefined();
    });

    it("is saved on its own and leaves the other details alone", async () => {
        const before = { by: "Alex", year: "2026", look: { background: "#000" } as any };
        const after = await prepareProductDetails(JSON.stringify({ onlyPageCover: true, pageCover: pic }), before);
        expect(after.by).toBe("Alex");
        expect(after.look).toEqual({ background: "#000" });
        expect(after.pageCover?.file).toBe("https://files.example/p.webp");
    });

    it("is removed when none is given", async () => {
        const after = await prepareProductDetails(JSON.stringify({ onlyPageCover: true }), { by: "Alex", pageCover: { mediaId: "m1", file: "/p.webp" } });
        expect(after.pageCover).toBeUndefined();
        expect(after.by).toBe("Alex");
    });

    it("is kept when the other details are saved", async () => {
        const after = await prepareProductDetails(JSON.stringify({ by: "Someone" }), { pageCover: { mediaId: "m1", file: "/p.webp" } });
        expect(after.by).toBe("Someone");
        expect(after.pageCover).toEqual({ mediaId: "m1", file: "/p.webp" });
    });
});
