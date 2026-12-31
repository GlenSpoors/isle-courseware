import CourseModel from "@/models/Course";
import DomainModel from "@/models/Domain";
import { nameMedia } from "@/lib/media-type";
import { isMediaProduct, productPath } from "@courselit/utils";

describe("Media have a type of their own", () => {
    const rows = [
        ["old-album", "course", "album", "media", "album"],
        ["old-file", "download", "download", "media", "download"],
        ["older-file", "download", undefined, "media", "download"],
        ["a-course", "course", "course", "course", "course"],
        ["older-course", "course", undefined, "course", undefined],
        ["mixed-up", "download", "course", "course", "course"],
        ["a-post", "blog", undefined, "blog", undefined],
        ["new-book", "media", "book", "media", "book"],
    ] as const;

    it("gives the ones from before their type, once, and leaves courses and posts alone", async () => {
        const domain = await DomainModel.create({ name: "media-type-test", email: "owner@example.com" });
        const all = CourseModel.collection as any;
        await all.insertMany(rows.map(([courseId, type, kind]) => ({ domain: domain._id, courseId, title: courseId, slug: courseId, type, certificate: true, ...(kind ? { kind } : {}) })));
        expect(await nameMedia(all)).toBe(4);
        expect(await nameMedia(all)).toBe(0);
        for (const [courseId, , , type, kind] of rows) {
            const now = await all.findOne({ courseId });
            expect([courseId, now.type, now.kind]).toEqual([courseId, type, kind]);
        }
        expect((await all.findOne({ courseId: "old-album" })).certificate).toBeUndefined();
        expect((await all.findOne({ courseId: "a-course" })).certificate).toBe(true);
        await all.deleteMany({ domain: domain._id });
        await DomainModel.deleteOne({ _id: domain._id });
    });

    it("opens media and courses at their own addresses", () => {
        expect(productPath({ type: "MEDIA", kind: "album", slug: "s", courseId: "1" }, "2")).toBe("/media/s/1/2");
        expect(productPath({ type: "course", slug: "s", courseId: "1" })).toBe("/course/s/1");
        expect(productPath({ kind: "book", slug: "s", id: "1" })).toBe("/media/s/1");
        expect(isMediaProduct({ type: "media" })).toBe(true);
        expect(isMediaProduct(null)).toBe(false);
    });
});
