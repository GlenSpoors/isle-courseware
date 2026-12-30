jest.mock("mongoose", () => {
    class ObjectId {
        _bsontype = "ObjectId";
    }
    return { __esModule: true, default: { Types: { ObjectId } } };
});

import mongoose from "mongoose";
import { swapIn } from "../media-uses";

const from = {
    mediaId: "oldPic123456",
    originalFileName: "old.jpg",
    mimeType: "image/jpeg",
    size: 10,
    access: "public",
    file: "https://cdn.example/g/oldPic123456/main.jpg",
    thumbnail: "https://cdn.example/g/oldPic123456/thumb.webp",
};
const to = {
    mediaId: "newPic654321",
    originalFileName: "new.png",
    mimeType: "image/png",
    size: 20,
    access: "public",
    file: "https://cdn.example/g/newPic654321/main.png",
    thumbnail: "https://cdn.example/g/newPic654321/thumb.webp",
};

describe("swapIn (Files page: Replace)", () => {
    it("swaps a picture field and keeps its caption", () => {
        const id = new mongoose.Types.ObjectId();
        const { value, changed } = swapIn({ _id: id, featuredImage: { ...from, caption: "Hello" }, title: "A" }, from, to);
        expect(changed).toBe(true);
        expect(value._id).toBe(id);
        expect(value.featuredImage).toEqual({ ...to, caption: "Hello" });
        expect(value.title).toBe("A");
    });

    it("swaps addresses inside text, also from another host", () => {
        const doc = JSON.stringify({ type: "image", attrs: { src: "https://other.host/x/oldPic123456/main.jpeg" } });
        const { value, changed } = swapIn({ content: doc, list: [{ src: from.thumbnail }] }, from, to);
        expect(changed).toBe(true);
        expect(value.content).toContain(to.file);
        expect(value.content).not.toContain("oldPic123456");
        expect(value.list[0].src).toBe(to.thumbnail);
    });

    it("leaves other records alone", () => {
        const d = new Date();
        const { value, changed } = swapIn({ at: d, pic: { mediaId: "someoneElse99" }, n: 3 }, from, to);
        expect(changed).toBe(false);
        expect(value.at).toBe(d);
        expect(value.pic.mediaId).toBe("someoneElse99");
    });
});
