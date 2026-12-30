/**
 * Recorded terms acceptance, access records, and the daily seals that show they are unchanged.
 */
import mongoose from "mongoose";
import {
    checkTimestampAnswer,
    deleteOldAccess,
    sealRecords,
    sealText,
    sha256,
    stampSeals,
    timestampRequest,
    verifyRecords,
} from "@courselit/common-logic";
import PageModel from "@/models/Page";
import UserModel from "@/models/User";
import CourseModel from "@/models/Course";
import LessonModel from "@/models/Lesson";
import ProtectionSettingModel from "@/models/ProtectionSetting";
import TermsVersionModel from "@/models/TermsVersion";
import TermsAcceptanceModel from "@/models/TermsAcceptance";
import AccessRecordModel from "@/models/AccessRecord";
import {
    acceptAtCheckout,
    pageText,
    recordAcceptance,
    termsState,
    TICK_FIRST,
} from "@/lib/terms";
import {
    noteLessonOpened,
    noteSignIn,
    recordAccess,
    REPEAT_MS,
} from "@/lib/access-records";
import protection from "../index";
import constants from "@/config/constants";

const domain = new mongoose.Types.ObjectId();
const other = new mongoose.Types.ObjectId();
const headers = new Headers({
    "x-forwarded-for": "203.0.113.9",
    "user-agent": "Test browser",
});
const buyer: any = {
    userId: "buyer-1",
    email: "buyer@example.com",
    permissions: [],
};
const owner: any = {
    userId: "owner-1",
    email: "owner@example.com",
    permissions: [constants.permissions.manageSettings],
};

const doc = (...lines: string[]) => ({
    type: "doc",
    content: lines.map((text) => ({
        type: "paragraph",
        content: [{ type: "text", text }],
    })),
});
const layout = (words: string, padding = "py-4") => [
    { name: "header", widgetId: "h", settings: { title: "Menu" } },
    {
        name: "rich-text",
        widgetId: "r",
        settings: { text: doc("Terms of Use", words), verticalPadding: padding },
    },
    { name: "footer", widgetId: "f", settings: { title: "Footer" } },
];

async function page(pageId: string, words: string, padding?: string) {
    await (PageModel as any).collection.updateOne(
        { domain, pageId },
        { $set: { layout: layout(words, padding) } },
        { upsert: true },
    );
}

const switchOn = (values: Record<string, unknown>) =>
    ProtectionSettingModel.updateOne(
        { domain },
        { $set: values },
        { upsert: true },
    );

const db = () => mongoose.connection.db!;

beforeEach(async () => {
    for (const name of [
        "pages",
        "users",
        "courses",
        "lessons",
        "protectionsettings",
        "termsversions",
        "termsacceptances",
        "accessrecords",
        "recordseals",
    ]) {
        await db().collection(name).deleteMany({});
    }
});

describe("the words that make a version", () => {
    it("takes the page's words, not its header, footer or looks", () => {
        const text = pageText(layout("You agree."));
        expect(text).toBe("Terms of Use\nYou agree.");
        expect(pageText(layout("You agree.", "py-12"))).toBe(text);
    });

    it("includes where links go", () => {
        const text = pageText([
            {
                name: "rich-text",
                settings: {
                    text: {
                        type: "doc",
                        content: [
                            {
                                type: "paragraph",
                                content: [
                                    {
                                        type: "text",
                                        text: "the licence",
                                        marks: [
                                            {
                                                type: "link",
                                                attrs: { href: "/p/licence" },
                                            },
                                        ],
                                    },
                                ],
                            },
                        ],
                    },
                },
            },
        ]);
        expect(text).toBe("the licence (/p/licence)");
    });
});

describe("accepting the terms", () => {
    it("asks nothing until switched on, and nothing without a Terms page", async () => {
        await page("terms", "You agree.");
        expect((await termsState(domain, buyer)).on).toBe(false);
        expect(
            await acceptAtCheckout({
                domain,
                user: buyer,
                accepted: undefined,
                item: "Album",
                headers,
            }),
        ).toBeNull();
        expect(await TermsAcceptanceModel.countDocuments()).toBe(0);

        await switchOn({ askTerms: true });
        await (PageModel as any).collection.deleteMany({});
        expect((await termsState(domain, buyer)).on).toBe(false);
    });

    it("refuses a checkout without the tick and records one with it", async () => {
        await page("terms", "You agree.");
        await page("privacy", "We keep records.");
        await switchOn({ askTerms: true });
        const state = await termsState(domain, buyer);
        expect(state).toMatchObject({
            on: true,
            required: true,
            changed: false,
        });
        const buy = (accepted: unknown) =>
            acceptAtCheckout({
                domain,
                user: buyer,
                accepted,
                item: "Album",
                headers,
            });
        expect(await buy(undefined)).toBe(TICK_FIRST);
        expect(await buy("an older version")).toBe(TICK_FIRST);
        expect(await TermsAcceptanceModel.countDocuments()).toBe(0);
        expect(await buy(state.version)).toBeNull();
        const record: any = await TermsAcceptanceModel.findOne().lean();
        expect(record).toMatchObject({
            userId: "buyer-1",
            email: "buyer@example.com",
            context: "checkout",
            item: "Album",
            ip: "203.0.113.9",
            userAgent: "Test browser",
            termsVersion: state.version,
            privacyVersion: state.privacyVersion,
            wording: state.wording,
        });
        expect(state.privacyVersion).toHaveLength(64);
        expect((await termsState(domain, buyer)).required).toBe(false);
    });

    it("asks again when the words change, and keeps every version", async () => {
        await page("terms", "You agree.");
        await switchOn({ askTerms: true });
        const first = await termsState(domain, buyer);
        await recordAcceptance({
            domain,
            user: buyer,
            state: first,
            context: "sign-in",
            headers,
        });
        // Only the spacing: the same words, the same version.
        await page("terms", "You agree.", "py-12");
        expect((await termsState(domain, buyer)).required).toBe(false);

        await page("terms", "You agree to more.");
        const second = await termsState(domain, buyer);
        expect(second).toMatchObject({ required: true, changed: true });
        expect(second.version).not.toBe(first.version);
        const kept: any[] = await TermsVersionModel.find({
            domain,
            kind: "terms",
        }).lean();
        expect(kept.map((v) => v.text).sort()).toEqual([
            "Terms of Use\nYou agree to more.",
            "Terms of Use\nYou agree.",
        ]);
        expect(sha256(kept[0].text)).toBe(kept[0].versionId);
    });

    it("does not stop the people who run the site", async () => {
        await page("terms", "You agree.");
        await switchOn({ askTerms: true });
        expect((await termsState(domain, owner)).required).toBe(false);
    });
});

describe("access records", () => {
    const opened = {
        domain,
        userId: "buyer-1",
        kind: "ebook" as const,
        courseId: "c1",
        lessonId: "l1",
        file: "book.epub",
        ip: "203.0.113.9",
        userAgent: "Test browser",
    };

    beforeEach(async () => {
        await (UserModel as any).collection.insertOne({
            _id: new mongoose.Types.ObjectId("777777777777777777777777"),
            domain,
            userId: "buyer-1",
            email: "buyer@example.com",
        });
        await (CourseModel as any).collection.insertOne({
            domain,
            courseId: "c1",
            title: "The Book",
        });
        await (LessonModel as any).collection.insertOne({
            domain,
            lessonId: "l1",
            title: "E-book file",
        });
    });

    it("records nothing until switched on", async () => {
        await recordAccess(opened);
        expect(await AccessRecordModel.countDocuments()).toBe(0);
    });

    it("records who, what, when and from where, once for repeats", async () => {
        await switchOn({ recordAccess: true });
        await recordAccess(opened);
        await recordAccess(opened);
        const rows: any[] = await AccessRecordModel.find().lean();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            email: "buyer@example.com",
            item: "The Book › E-book file",
            file: "book.epub",
            ip: "203.0.113.9",
        });
        // Another address, or later on, is another record.
        await recordAccess({ ...opened, ip: "198.51.100.1" });
        await AccessRecordModel.updateMany(
            { ip: "203.0.113.9" },
            { $set: { at: new Date(Date.now() - REPEAT_MS - 1000) } },
        );
        await recordAccess(opened);
        expect(await AccessRecordModel.countDocuments()).toBe(3);
    });

    it("notes lessons that need enrolment, and sign-ins", async () => {
        await switchOn({ recordAccess: true });
        const ctx = {
            user: buyer,
            subdomain: { _id: domain },
            ip: "203.0.113.9",
            userAgent: "Test browser",
        };
        const lesson = {
            courseId: "c1",
            lessonId: "l1",
            media: { originalFileName: "track.mp3" },
        };
        await noteLessonOpened(ctx, { ...lesson, requiresEnrollment: false });
        await noteLessonOpened(
            { ...ctx, user: undefined },
            { ...lesson, requiresEnrollment: true },
        );
        await noteLessonOpened(ctx, { ...lesson, requiresEnrollment: true });
        await noteSignIn(
            { userId: "777777777777777777777777", ipAddress: "192.0.2.4" },
            null,
        );
        const rows: any[] = await AccessRecordModel.find()
            .sort({ at: 1 })
            .lean();
        expect(rows.map((r) => [r.kind, r.file, r.ip])).toEqual([
            ["lesson", "track.mp3", "203.0.113.9"],
            ["sign-in", "", "192.0.2.4"],
        ]);
    });

    it("never stands in the way when recording fails", async () => {
        await switchOn({ recordAccess: true });
        const spy = jest
            .spyOn(AccessRecordModel, "create")
            .mockRejectedValueOnce(new Error("no room"));
        await expect(recordAccess(opened)).resolves.toBeUndefined();
        spy.mockRestore();
    });
});

describe("seals", () => {
    const at = (day: string, time = "10:00:00") =>
        new Date(`${day}T${time}.000Z`);
    const access = (day: string, email: string) => ({
        domain,
        userId: email,
        email,
        kind: "lesson",
        item: "Album",
        ip: "203.0.113.9",
        at: at(day),
    });
    const now = at("2026-12-05");

    beforeEach(async () => {
        await AccessRecordModel.create([
            access("2026-12-01", "a@example.com"),
            access("2026-12-01", "b@example.com"),
            access("2026-12-03", "c@example.com"),
            // Today: not finished, so not sealed yet.
            access("2026-12-05", "d@example.com"),
        ]);
        await TermsAcceptanceModel.create({
            domain,
            userId: "a",
            context: "checkout",
            termsVersion: "v",
            wording: "I accept.",
            at: at("2026-12-01"),
        });
    });

    it("seals each finished day with records, chained, once", async () => {
        expect(await sealRecords(db(), domain, now)).toBe(2);
        expect(await sealRecords(db(), domain, now)).toBe(0);
        const seals: any[] = await db()
            .collection("recordseals")
            .find({ domain })
            .sort({ day: 1 })
            .toArray();
        expect(seals.map((s) => s.day)).toEqual(["2026-12-01", "2026-12-03"]);
        expect(seals[0].access.count).toBe(2);
        expect(seals[0].acceptance.count).toBe(1);
        expect(seals[1].previous).toBe(seals[0].hash);
        expect(sha256(sealText(seals[1]))).toBe(seals[1].hash);
        // Another site's records are its own.
        expect(await sealRecords(db(), other, now)).toBe(0);
        expect(await verifyRecords(db(), domain)).toMatchObject({
            days: 2,
            records: 4,
            problems: [],
        });
    });

    it("waits a few minutes after a day ends", async () => {
        const justAfter = at("2026-12-02", "00:05:00");
        expect(await sealRecords(db(), domain, justAfter)).toBe(0);
        expect(
            await sealRecords(db(), domain, at("2026-12-02", "00:11:00")),
        ).toBe(1);
    });

    it.each([
        [
            "a changed record",
            () =>
                db()
                    .collection("accessrecords")
                    .updateOne(
                        { email: "a@example.com" },
                        { $set: { ip: "1.2.3.4" } },
                    ),
            /2026-12-01: the access records have been changed/,
        ],
        [
            "a removed acceptance",
            () => db().collection("termsacceptances").deleteMany({}),
            /2026-12-01: 1 terms acceptances were sealed, 0 are there now/,
        ],
        [
            "a record slipped into a quiet day",
            () =>
                AccessRecordModel.create(
                    access("2026-12-02", "x@example.com"),
                ),
            /2026-12-02: there are access records/,
        ],
        [
            "a removed seal",
            () =>
                db()
                    .collection("recordseals")
                    .deleteOne({ day: "2026-12-01" }),
            /does not follow on/,
        ],
        [
            "a rewritten seal",
            () =>
                db()
                    .collection("recordseals")
                    .updateOne(
                        { day: "2026-12-03" },
                        { $set: { "access.count": 9 } },
                    ),
            /the seal itself has been changed/,
        ],
    ])("shows %s", async (_, tamper, expected) => {
        await sealRecords(db(), domain, now);
        await tamper();
        const { problems } = await verifyRecords(db(), domain);
        expect(problems.join("\n")).toMatch(expected);
    });

    it("deletes old access records but keeps acceptances and still checks out", async () => {
        await sealRecords(db(), domain, now);
        expect(await deleteOldAccess(db(), domain, 0, now)).toBe(0);
        const later = at("2027-01-02");
        expect(await deleteOldAccess(db(), domain, 1, later)).toBe(2);
        expect(await AccessRecordModel.countDocuments()).toBe(2);
        expect(await TermsAcceptanceModel.countDocuments()).toBe(1);
        expect((await verifyRecords(db(), domain)).problems).toEqual([]);
    });

    it("time-stamps seals, trying the next service when one fails", async () => {
        await sealRecords(db(), domain, now);
        const asked: string[] = [];
        const ask = async (server: string, hash: string) => {
            asked.push(server);
            if (server === "http://down") throw new Error("down");
            return Buffer.from(hash, "hex").toString("base64");
        };
        expect(
            await stampSeals(db(), domain, ["http://down", "http://up"], ask),
        ).toMatchObject({ stamped: 2 });
        expect(asked).toEqual([
            "http://down",
            "http://up",
            "http://down",
            "http://up",
        ]);
        expect(await verifyRecords(db(), domain)).toMatchObject({
            unstamped: 0,
            problems: [],
        });
    });

    it("leaves a seal for later when no service answers", async () => {
        await sealRecords(db(), domain, now);
        const ask = jest.fn().mockRejectedValue(new Error("down"));
        const result = await stampSeals(db(), domain, ["http://down"], ask);
        expect(result.stamped).toBe(0);
        expect(result.error).toContain("down");
        expect(ask).toHaveBeenCalledTimes(1);
    });

    it("writes a standard time-stamp request and checks the answer", () => {
        const hash = sha256("abc");
        const nonce = Buffer.from("4142434445464748", "hex");
        expect(timestampRequest(hash, nonce).toString("hex")).toBe(
            `3043020101303130 0d060960864801650304020105000420${hash}020841424344454647480101ff`.replace(
                " ",
                "",
            ),
        );
        // Just the parts that are looked at: the status, then the fingerprint and the one-off number.
        const answer = (status: number) =>
            Buffer.from(
                `302f300302010${status}${hash}${nonce.toString("hex")}`,
                "hex",
            );
        expect(() =>
            checkTimestampAnswer(answer(0), hash, nonce),
        ).not.toThrow();
        expect(() => checkTimestampAnswer(answer(2), hash, nonce)).toThrow(
            /refused/,
        );
        expect(() =>
            checkTimestampAnswer(answer(0), sha256("other"), nonce),
        ).toThrow(/something else/);
    });
});

describe("the Records page", () => {
    const ctx = (user: any): any => ({ user, subdomain: { _id: domain } });
    const run = (name: string, args: any, user: any = owner) =>
        (protection.queries as any)[name]
            ? (protection.queries as any)[name].resolve(null, args, ctx(user))
            : (protection.mutations as any)[name].resolve(
                  null,
                  args,
                  ctx(user),
              );

    it("is only for the people who run the site", async () => {
        for (const name of [
            "getProtectionPage",
            "getRecords",
            "getTermsText",
            "getDayProof",
            "checkRecords",
            "saveProtection",
        ]) {
            await expect(run(name, {}, buyer)).rejects.toThrow(/not allowed/);
            await expect(run(name, {}, null)).rejects.toThrow();
        }
    });

    it("saves the choices, refusing to ask without a Terms page", async () => {
        await expect(run("saveProtection", { askTerms: true })).rejects.toThrow(
            /Terms page/,
        );
        await page("terms", "You agree to [something].");
        await run("saveProtection", {
            askTerms: true,
            recordAccess: true,
            keepMonths: 24,
            tickWording: "  I agree.  ",
        });
        const shown = await run("getProtectionPage", {});
        expect(shown).toMatchObject({
            askTerms: true,
            recordAccess: true,
            keepMonths: 24,
            tickWording: "I agree.",
            terms: { unfinished: true },
            privacy: null,
        });
        await expect(
            run("saveProtection", { keepMonths: -1 }),
        ).rejects.toThrow();
    });

    it("finds records by person and by words, taken literally", async () => {
        await AccessRecordModel.create([
            {
                domain,
                userId: "a",
                email: "a+test@example.com",
                kind: "ebook",
                item: "The (Book)",
            },
            {
                domain,
                userId: "b",
                email: "b@example.com",
                kind: "album",
                item: "Album",
            },
            { domain: other, userId: "a", kind: "album" },
        ]);
        expect((await run("getRecords", {})).total).toBe(2);
        expect((await run("getRecords", { userId: "b" })).total).toBe(1);
        const found = await run("getRecords", { search: "(book)" });
        expect(found.rows.map((r: any) => r.userId)).toEqual(["a"]);
        expect((await run("getRecords", { search: ".*" })).total).toBe(0);
    });

    it("hands out a day's proof whose fingerprints match", async () => {
        await AccessRecordModel.create({
            domain,
            userId: "a",
            kind: "ebook",
            at: new Date("2026-11-01T01:00:00Z"),
        });
        await sealRecords(db(), domain);
        const proof = await run("getDayProof", { day: "2026-11-01" });
        expect(sha256(proof.seal)).toBe(proof.hash);
        expect(proof.seal).toContain(`access: 1 ${sha256(proof.access)}`);
        expect(proof.seal).toContain(
            `acceptance: 0 ${sha256(proof.acceptance)}`,
        );
        expect((await run("checkRecords", {})).problems).toEqual([]);
    });
});
