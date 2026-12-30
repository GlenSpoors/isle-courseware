/**
 * Short posts in the Feed: who can write, who can delete, what is kept.
 */
import mongoose from "mongoose";
import UserModel from "@/models/User";
import QuickPostModel from "@/models/QuickPost";
import CourseModel from "@/models/Course";
import constants from "@/config/constants";
import quickposts from "../index";
import { kindOf, MAX_PER_HOUR } from "../logic";

jest.mock("@/services/medialit", () => ({
    sealMedia: jest.fn(async (mediaId: string) => ({
        mediaId,
        originalFileName: `${mediaId}.jpg`,
        mimeType: "image/jpeg",
        size: 10,
        access: "public",
        file: `http://files/${mediaId}/main.jpg`,
        thumbnail: `http://files/${mediaId}/thumb.webp`,
    })),
    deleteMedia: jest.fn(async () => true),
    // a fresh upload lives under /i/<id>/; a file already in use under /p/<id>/
    getMedia: jest.fn(async (mediaId: string) => ({
        mediaId,
        file: mediaId.startsWith("inuse") ? `http://files/b/p/${mediaId}/main.jpg` : `http://files/b/i/${mediaId}/main.jpg?sig=1`,
    })),
}));
import { deleteMedia } from "@/services/medialit";

const domain = new mongoose.Types.ObjectId();
const ctxFor = (userId: string, permissions: string[] = []) =>
    ({ subdomain: { _id: domain }, user: { userId, permissions } }) as any;
const member = ctxFor("m1");
const other = ctxFor("m2");
const mod = ctxFor("boss", [constants.permissions.manageCommunity]);
const create = (args: any, ctx: any) => (quickposts.mutations.createQuickPost.resolve as any)(null, args, ctx);
const list = (args: any, ctx: any) => (quickposts.queries.getQuickPosts.resolve as any)(null, args, ctx);
const del = (postId: string, ctx: any) => (quickposts.mutations.deleteQuickPost.resolve as any)(null, { postId }, ctx);

describe("short posts", () => {
    beforeAll(async () => {
        await UserModel.create({ domain, userId: "m1", email: "m1@example.com", name: "Mia", active: true, unsubscribeToken: "a", purchases: [], permissions: [] });
        await UserModel.create({ domain, userId: "m2", email: "m2@example.com", name: "Ned", active: true, unsubscribeToken: "b", purchases: [], permissions: [] });
    });
    afterAll(async () => {
        await QuickPostModel.deleteMany({ domain });
        await UserModel.deleteMany({ domain });
    });

    it("tell pictures, sounds and videos from other files", () => {
        expect(kindOf("image/png")).toBe("image");
        expect(kindOf("audio/mpeg")).toBe("audio");
        expect(kindOf("video/mp4")).toBe("video");
        expect(kindOf("application/pdf")).toBeNull();
    });

    it("need someone signed in, and something in them", async () => {
        await expect(create({ text: "hi" }, { subdomain: { _id: domain } })).rejects.toThrow();
        await expect(create({ text: "   " }, member)).rejects.toThrow(/Write something/);
        await expect(create({ text: "x", media: [{ mediaId: "p", mimeType: "application/pdf" }] }, member)).rejects.toThrow(/Only pictures/);
    });

    it("keep the words and the sealed picture, and show them with the author's name", async () => {
        const made = await create({ text: "  A short one  ", media: [{ mediaId: "m-1", mimeType: "image/jpeg" }] }, member);
        expect(made).toMatchObject({ text: "A short one", userId: "m1", canDelete: true, author: { name: "Mia" } });
        expect(made.media[0]).toMatchObject({ kind: "image", url: "http://files/m-1/main.jpg" });
        const seen = await list({}, other);
        expect(seen[0]).toMatchObject({ postId: made.postId, canDelete: false });
    });

    it("hold only the first four files and 1000 characters", async () => {
        const made = await create({ text: "x".repeat(1500), media: ["a", "b", "c", "d", "e"].map((id) => ({ mediaId: id, mimeType: "image/png" })) }, member);
        expect(made.text).toHaveLength(1000);
        expect(made.media).toHaveLength(4);
    });

    it("can be removed by their writer or a moderator, not by another member", async () => {
        const made = await create({ text: "to go", media: [{ mediaId: "gone", mimeType: "image/png" }] }, member);
        await expect(del(made.postId, other)).rejects.toThrow();
        expect(await del(made.postId, member)).toBe(true);
        expect(deleteMedia).toHaveBeenCalledWith("gone");
        expect((await list({}, other)).some((p: any) => p.postId === made.postId)).toBe(false);
        const again = await create({ text: "mod removes" }, other);
        expect(await del(again.postId, mod)).toBe(true);
    });

    it("only take files just uploaded, never a file already in use elsewhere", async () => {
        await expect(create({ text: "x", media: [{ mediaId: "inuse-lesson-video", mimeType: "video/mp4" }] }, member)).rejects.toThrow(/just uploaded/);
    });

    it("are limited to a number an hour for each member", async () => {
        const busy = ctxFor("m3");
        for (let i = 0; i < MAX_PER_HOUR; i++) await create({ text: "post " + i }, busy);
        await expect(create({ text: "one too many" }, busy)).rejects.toThrow(/one hour/);
    });

    it("can be listed for one member", async () => {
        const mine = await list({ userId: "m2" }, member);
        expect(mine.every((p: any) => p.userId === "m2")).toBe(true);
    });

    it("show only published, public blogs as cards in the Feed, newest first, with a short preview", async () => {
        const doc = (t: string) => JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: t }] }] });
        const mk = (n: string, extra: any, at: string) =>
            CourseModel.create({ domain, courseId: "fb-" + n, title: "Blog " + n, slug: "blog-" + n, type: "blog", creatorId: "m1", costType: "free", cost: 0, description: doc("Words of " + n), createdAt: new Date(at), updatedAt: new Date(at), ...extra });
        await mk("old", { published: true, privacy: "public" }, "2019-01-01");
        await mk("new", { published: true, privacy: "public" }, "2019-06-01");
        await mk("unlisted", { published: true, privacy: "unlisted" }, "2019-07-01");
        await mk("draft", { published: false, privacy: "public" }, "2019-08-01");
        const cards = await (quickposts.queries.getFeedBlogs.resolve as any)(null, {}, member);
        const mine = cards.filter((c: any) => c.courseId.startsWith("fb-"));
        expect(mine.map((c: any) => c.title)).toEqual(["Blog new", "Blog old"]);
        expect(mine[0]).toMatchObject({ summary: "Words of new", link: "/blog/blog-new/fb-new" });
        await expect((quickposts.queries.getFeedBlogs.resolve as any)(null, {}, { subdomain: { _id: domain } })).rejects.toThrow();
        await CourseModel.deleteMany({ domain, courseId: /^fb-/ });
    });
});
