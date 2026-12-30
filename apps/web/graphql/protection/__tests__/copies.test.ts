/**
 * Personal copies: the register, who gets which file, and that nothing goes out as it is because the site's file finisher is
 * away, slow or wrong. The finisher here is a stand-in: it puts the number at the end of a file, which no real one would.
 */
import http from "node:http";
import mongoose from "mongoose";
import { personalPictureLinks, pictureIn } from "@/lib/copies/lesson-pictures";
import { copyKind, findCopies, orderFor, personalCopy } from "@/lib/copies";
import { finisherReady, NotReady } from "@/lib/copies/finisher";
import { offerPersonalCopy } from "@/lib/copies/offer";
import CopyModel from "@/models/Copy";
import MembershipModel from "@/models/Membership";
import InvoiceModel from "@/models/Invoice";
import CourseModel from "@/models/Course";
import ProtectionSettingModel from "@/models/ProtectionSetting";
import protection from "../index";
import constants from "@/config/constants";

jest.mock("@/services/logger", () => ({ error: jest.fn(), warn: jest.fn(), info: jest.fn() }));

describe("the pictures inside a lesson", () => {
    const stored = "https://files.test/store/pic-1/main.jpg";
    const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "image", attrs: { src: stored, alt: "A" } }] }, { type: "image", attrs: { src: "https://elsewhere.test/a.jpg" } }] };
    const slides = { items: [{ mediaId: "pic-2", kind: "image", file: "https://files.test/store/pic-2/main.png", thumbnail: "t" }, { mediaId: "film", kind: "video", file: "https://files.test/store/film/main.mp4" }] };

    it("are sent to the person's own copies, those from the file store only", () => {
        const text: any = personalPictureLinks(doc, "l-1");
        expect(text.content[0].content[0].attrs.src).toBe("/api/copy/l-1?picture=pic-1");
        expect(text.content[1].attrs.src).toBe("https://elsewhere.test/a.jpg");
        expect(doc.content[0].content![0].attrs.src).toBe(stored);
        const show: any = personalPictureLinks(slides, "l-1");
        expect(show.items[0].file).toBe("/api/copy/l-1?picture=pic-2");
        expect(show.items[1].file).toContain("main.mp4");
        expect(personalPictureLinks({ type: "doc", content: [] }, "l-1")).toBeNull();
        expect(pictureIn(doc, "pic-1")).toMatchObject({ address: stored, ending: "jpg" });
        expect(pictureIn(slides, "pic-2")?.ending).toBe("png");
        expect(pictureIn(slides, "film")).toBeNull();
        expect(pictureIn(doc, "pic-9")).toBeNull();
    });
});

const domainId = new mongoose.Types.ObjectId();
const domain: any = { _id: domainId, name: "main", settings: { title: "Example Press" } };
const buyer: any = { userId: "buyer-1", email: "buyer@example.com", name: "Bo Buyer", permissions: [] };
const course: any = { courseId: "book-1", title: "The Test Book", creatorId: "owner-1" };
const lesson: any = { lessonId: "l-1", courseId: "book-1", title: "The Test Book" };
const media: any = { mediaId: "m-1", originalFileName: "book.pdf", mimeType: "application/pdf", access: "public", file: "http://files.test/book.pdf", size: 1000 };
const headers = new Headers({ host: "members.example.com" });
const text = (words: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] });

describe("the register and who gets what", () => {
    const realFetch = global.fetch;
    const KEY = "a key for tests";
    let finisher: http.Server;
    let address = "";
    let mode = "";
    let asked: any[] = [];
    const made = new Map<string, Buffer>();
    beforeAll(async () => {
        finisher = http.createServer(async (req, res) => {
            const parts: Buffer[] = [];
            for await (const p of req) parts.push(p as Buffer);
            const body = Buffer.concat(parts);
            const json = (status: number, value: any) => {
                res.writeHead(status, { "content-type": "application/json" });
                res.end(typeof value === "string" ? value : JSON.stringify(value));
            };
            const details = req.headers["x-details"] ? JSON.parse(Buffer.from(String(req.headers["x-details"]), "base64url").toString()) : null;
            asked.push({ url: req.url, details, length: body.length, range: req.headers.range });
            if (req.headers.authorization !== `Bearer ${KEY}`) return json(401, {});
            if (mode === "busy") return json(503, { reason: "busy" });
            if (mode === "nonsense") return json(200, "<html>hello</html>");
            if (mode === "cut") return res.destroy();
            if (req.url === "/health") return json(200, { ok: true });
            if (req.url === "/words") {
                const b = JSON.parse(body.toString());
                if (JSON.stringify(b).includes("Nothing")) return json(200, {});
                return json(200, { ...(b.content ? { content: text(`mine ${b.number}`) } : {}), ...(b.transcript ? { transcript: `mine ${b.number}` } : {}), label: `L${b.number}` });
            }
            if (req.url === "/find") return json(200, { found: [{ number: Number(/no (\d+)/.exec(body.toString())?.[1]), code: "L", how: ["the words"] }], notes: ["a note"] });
            if (details.file === "m-bad") return json(422, { reason: "It is damaged." });
            const id = `${details.file}/${details.number}/${details.line}`;
            if (body.length) made.set(id, Buffer.concat([body, Buffer.from(` for no ${details.number}`)]));
            const copy = made.get(id);
            if (!copy) return json(409, {});
            const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? "");
            const out = range ? copy.subarray(Number(range[1]), Number(range[2]) + 1) : copy;
            res.writeHead(range ? 206 : 200, {
                "content-type": details.kind === "audio" ? "audio/mpeg" : "application/pdf", "content-length": out.length, "x-label": `L${details.number}`,
                "x-ending": details.kind === "audio" ? "mp3" : "", ...(range ? { "content-range": `bytes ${range[1]}-${range[2]}/${copy.length}` } : {}),
            });
            res.end(out);
        });
        await new Promise<void>((ok) => finisher.listen(0, "127.0.0.1", ok));
        address = `http://127.0.0.1:${(finisher.address() as any).port}`;
    });
    beforeEach(async () => {
        for (const name of ["copyrecords", "memberships", "invoices", "protectionsettings", "courses"]) {
            await mongoose.connection.db!.collection(name).deleteMany({});
        }
        global.fetch = jest.fn(async () => new Response("the original")) as any;
        process.env.FINISH_PROGRAM = address;
        process.env.FINISH_KEY = KEY;
        mode = "";
        asked = [];
        made.clear();
    });
    afterAll(() => {
        global.fetch = realFetch;
        delete process.env.FINISH_PROGRAM;
        delete process.env.FINISH_KEY;
        finisher.closeAllConnections();
        finisher.close();
    });

    const switchOn = () =>
        ProtectionSettingModel.updateOne({ domain: domainId }, { $set: { markCopies: true } }, { upsert: true });
    const ask = (over: any = {}) => personalCopy({ domain, user: buyer, course, lesson, media, headers, ...over });
    const read = async (copy: any) => {
        const parts: Buffer[] = [];
        for await (const p of copy.stream) parts.push(p);
        return Buffer.concat(parts).toString();
    };
    const membership = (over: any = {}) =>
        (MembershipModel as any).collection.insertOne({
            domain: domainId, membershipId: "ms-1", userId: "buyer-1", entityType: "course", entityId: "book-1",
            paymentPlanId: "plan-1", sessionId: "s-1", status: "active", ...over,
        });
    const invoice = (over: any = {}) =>
        (InvoiceModel as any).collection.insertOne({
            domain: domainId, invoiceId: "inv-1", number: "000123", membershipId: "ms-1", membershipSessionId: "s-1",
            amount: 12, status: "paid", createdAt: new Date(), ...over,
        });
    const open = async (user: any, over: any = {}) => {
        const item: any = { ...lesson, content: text("The words"), transcript: "Sing along", media, ...over };
        await offerPersonalCopy({ subdomain: domain, user }, item);
        return item;
    };

    it("knows which files have copies", () => {
        const kind = (originalFileName: string, mimeType = "") => copyKind({ mediaId: "x", originalFileName, mimeType });
        expect(copyKind(media)).toBe("pdf");
        expect([kind("A.EPUB"), kind("song.MP3"), kind("x", "audio/wav"), kind("talk.m4a", "audio/mp4"), kind("clip.mp4"), kind("x", "video/webm"), kind("art.png")]).toEqual(["epub", "audio", "audio", "audio", "video", "video", "picture"]);
        expect([kind("tool.zip"), kind("notes.txt", "text/plain"), kind("clip.avi", "video/x-msvideo"), copyKind({})]).toEqual([null, null, null, null]);
    });

    it("finds the order that paid, also through a community's plan, and none for free or refunded", async () => {
        expect(await orderFor(domainId, "buyer-1", "book-1")).toBe("");
        await membership();
        await invoice({ amount: 0 });
        expect(await orderFor(domainId, "buyer-1", "book-1")).toBe("");
        await invoice({ invoiceId: "inv-2", refundedAt: new Date() });
        expect(await orderFor(domainId, "buyer-1", "book-1")).toBe("");
        await invoice({ invoiceId: "inv-3" });
        expect(await orderFor(domainId, "buyer-1", "book-1")).toBe("000123");

        await mongoose.connection.db!.collection("memberships").deleteMany({});
        await mongoose.connection.db!.collection("invoices").deleteMany({});
        await membership({ membershipId: "ms-c", entityType: "course", isIncludedInPlan: true, sessionId: "s-child" });
        await membership({ membershipId: "ms-p", entityType: "community", entityId: "club", sessionId: "s-p" });
        await invoice({ membershipId: "ms-p", membershipSessionId: "s-p", number: "000200" });
        expect(await orderFor(domainId, "buyer-1", "book-1")).toBe("000200");
    });

    it("gives nothing until switched on", async () => {
        expect(await ask()).toBeNull();
        expect((await open(buyer)).content).toEqual(text("The words"));
        expect(asked).toEqual([]);
        expect(await CopyModel.countDocuments()).toBe(0);
    });

    it("gives a person the same copy each time, sends the original once, and finds it again", async () => {
        await switchOn();
        const free = await ask();
        const entry: any = await CopyModel.findOne().lean();
        expect(await read(free)).toBe(`the original for no ${entry.number}`);
        expect(entry).toMatchObject({ userId: "buyer-1", orderNo: "", code: free!.code, item: "The Test Book › The Test Book", times: 1, problem: "" });
        expect(asked.map((a) => a.length)).toEqual([0, 12]);
        expect(asked[0].details).toMatchObject({ kind: "pdf", number: entry.number, owner: "Example Press", work: "The Test Book", termsUrl: "https://members.example.com/p/terms", line: "" });
        expect(await read(await ask())).toContain("for no");
        expect(asked).toHaveLength(3);
        expect(await CopyModel.countDocuments()).toBe(1);

        await membership();
        await invoice();
        const bought = await ask();
        expect(bought!.code).not.toBe(free!.code);
        expect(asked.at(-1).details.line).toBe("Licensed to Bo Buyer, order 000123");
        const other = await ask({ user: { ...buyer, userId: "buyer-2", email: "two@example.com" } });
        expect(other!.code).not.toBe(bought!.code);
        const result = await findCopies(domainId, { text: await read(bought) });
        expect(result).toMatchObject({ notes: ["a note"], matches: [{ code: bought!.code, how: ["the words"], copy: { orderNo: "000123", email: "buyer@example.com" } }] });
        expect((await findCopies(domainId, { text: "no 123" })).matches[0]).toMatchObject({ copy: null });
        other!.stream.destroy();
    });

    it("passes on the part of a sound that a player asks for, counted once", async () => {
        await switchOn();
        const song = { mediaId: "m-song", access: "public", file: "http://files.test/song.wav", originalFileName: "song.wav", mimeType: "audio/wav" };
        const part = (range: string, again: boolean) => ask({ media: song, again, headers: new Headers({ host: "m.example.com", range }) });
        const first = await part("bytes=0-2", false);
        expect(first).toMatchObject({ status: 206, size: 3, ext: "mp3", type: "audio/mpeg" });
        expect(await read(first)).toBe("the");
        expect(await read(await part("bytes=4-11", true))).toBe("original");
        expect(((await CopyModel.findOne().lean()) as any).times).toBe(1);
        // Only players get parts.
        expect((await ask({ headers: new Headers({ host: "m.example.com", range: "bytes=0-2" }) }))!.status).toBe(200);
    });

    it("gives a file as it is, and says why, only when the finisher says it can't be done", async () => {
        await switchOn();
        expect(await ask({ media: { ...media, mediaId: "m-bad" } })).toBeNull();
        expect(await CopyModel.findOne({ mediaId: "m-bad" }).lean()).toMatchObject({ problem: "It is damaged.", code: "" });
    });

    it.each(["busy", "nonsense", "cut", "wrong key", "gone", "not set", "no original"])("hands nothing out when the finisher is of no help: %s", async (how) => {
        await switchOn();
        await (CourseModel as any).collection.insertOne({ domain: domainId, ...course });
        mode = how;
        if (how === "wrong key") process.env.FINISH_KEY = "another";
        if (how === "gone") process.env.FINISH_PROGRAM = "http://127.0.0.1:9";
        if (how === "not set") delete process.env.FINISH_PROGRAM;
        if (how === "no original") global.fetch = jest.fn(async () => new Response("", { status: 404 })) as any;
        await expect(ask()).rejects.toThrow(NotReady);
        expect(((await CopyModel.findOne({ mediaId: "m-1" }).lean()) as any)?.problem ?? "").toBe("");
        if (how === "no original") return;
        expect(await finisherReady()).toBe(false);
        expect(await open(buyer)).toMatchObject({ content: null, transcript: null, notReady: true, ownFile: "/api/copy/l-1" });
        expect(await open({ ...buyer, userId: "owner-1" })).toMatchObject({ content: text("The words"), transcript: "Sing along" });
        // A lesson without words opens as ever.
        expect((await open(buyer, { content: { questions: [] }, transcript: "", media: undefined })).notReady).toBeUndefined();
        await expect(findCopies(domainId, { text: "x" })).rejects.toThrow(NotReady);
        // And it can be tried again.
        mode = "";
        process.env.FINISH_PROGRAM = address;
        process.env.FINISH_KEY = KEY;
        expect((await ask())!.code).toMatch(/^L/);
        expect((await open(buyer)).content).not.toEqual(text("The words"));
    });

    it("sends a learner their own copy, and the product's managers everything as it is", async () => {
        await (CourseModel as any).collection.insertOne({ domain: domainId, ...course });
        await switchOn();
        const seen = await open(buyer);
        expect(seen.ownFile).toBe("/api/copy/l-1");
        const entry: any = await CopyModel.findOne().lean();
        expect(seen).toMatchObject({ content: text(`mine ${entry.number}`), transcript: `mine ${entry.number}` });
        await open(buyer);
        expect(await CopyModel.findOne().lean()).toMatchObject({ kind: "text", mediaId: "text:l-1", userId: "buyer-1", times: 2, file: "", code: `L${entry.number}` });
        expect(await CopyModel.countDocuments()).toBe(1);
        for (const user of [undefined, { ...buyer, userId: "owner-1" }, { ...buyer, permissions: [constants.permissions.manageAnyCourse] }]) {
            const item = await open(user);
            expect(item).toMatchObject({ content: text("The words"), transcript: "Sing along" });
            expect(item.ownFile).toBeUndefined();
        }
        // Nothing to finish: as it is, and not in the register. A session's banner is not a work handed out.
        const plain = await open({ ...buyer, userId: "buyer-3" }, { content: text("Nothing"), transcript: "", type: "unit" });
        expect(plain.content).toEqual(text("Nothing"));
        expect(plain.ownFile).toBeUndefined();
        expect(await CopyModel.countDocuments()).toBe(1);
    });

    it("is switched and listed from the Records page, by its managers only", async () => {
        const ctx: any = { subdomain: domain, user: { userId: "o", permissions: [constants.permissions.manageSettings] } };
        const save = protection.mutations.saveProtection.resolve;
        const on = { askTerms: false, recordAccess: false, keepMonths: 0, markCopies: true };
        delete process.env.FINISH_PROGRAM;
        await expect(save(null, on, ctx)).rejects.toThrow("no program");
        process.env.FINISH_PROGRAM = address;
        await save(null, on, ctx);
        expect((await ask())!.code).toBeTruthy();
        const listed: any = await protection.queries.getRecords.resolve(null, { which: "copy", search: "bo buy" }, ctx);
        expect(listed.total).toBe(1);
        expect(listed.rows[0]).toMatchObject({ email: "buyer@example.com", orderNo: "", problem: "", times: 1 });
        const page = JSON.stringify(await protection.queries.getProtectionPage.resolve(null, null, ctx));
        expect(page).toContain('"canFinish":true');
        expect(page).not.toMatch(/markKey|a key for tests/);
        await expect(
            protection.queries.getRecords.resolve(null, { which: "copy" }, { subdomain: domain, user: buyer } as any),
        ).rejects.toThrow();
    });
});
