/**
 * Plays of a track: whose count, and who may see them (lib/track-plays.ts).
 */
import mongoose from "mongoose";
import { countPlay, playsOf } from "@/lib/track-plays";
import CourseModel from "@/models/Course";
import LessonModel from "@/models/Lesson";
import TrackPlayModel from "@/models/TrackPlay";

const domain = new mongoose.Types.ObjectId();
const maker = { userId: "tp-maker", permissions: ["course:manage"], purchases: [] };
const owner = { userId: "tp-owner", permissions: ["course:manage_any"], purchases: [] };
const fan = { userId: "tp-fan", permissions: [], purchases: [{ courseId: "tp-album" }] };
const other = { userId: "tp-other", permissions: ["course:manage"], purchases: [] };
const day = (d: string) => new Date(`${d}T03:00:00Z`);

beforeAll(async () => {
    await (CourseModel as any).collection.insertOne({ domain, courseId: "tp-album", title: "Album", creatorId: "tp-maker" });
    const lesson = (lessonId: string, more = {}) => ({ domain, courseId: "tp-album", lessonId, title: lessonId, type: "audio", published: true, requiresEnrollment: true, ...more });
    await (LessonModel as any).collection.insertMany([lesson("tp-1"), lesson("tp-2", { requiresEnrollment: false }), lesson("tp-draft", { published: false }), lesson("tp-text", { type: "text" })]);
});

it("counts people who may hear it, not the maker or a manager", async () => {
    expect(await countPlay(domain, "tp-1", fan, "1.1.1.1", day("2026-12-01"))).toBe(true);
    expect(await countPlay(domain, "tp-1", fan, "1.1.1.1", day("2026-12-01"))).toBe(false); // the same moment again
    expect(await countPlay(domain, "tp-1", maker, "1.1.1.2")).toBe(false);
    expect(await countPlay(domain, "tp-1", owner, "1.1.1.3")).toBe(false);
    expect(await countPlay(domain, "tp-1", other, "1.1.1.4")).toBe(false); // has not got it
    expect(await countPlay(domain, "tp-1", null, "1.1.1.5")).toBe(false);
    expect(await countPlay(domain, "tp-2", null, "1.1.1.5", day("2026-10-01"))).toBe(true); // free to hear
    expect(await countPlay(domain, "tp-draft", fan, "1.1.1.1")).toBe(false);
    expect(await countPlay(domain, "tp-text", fan, "1.1.1.1")).toBe(false);
    expect(await countPlay(domain, "tp-none", fan, "1.1.1.1")).toBe(false);
});

it("shows them to the maker and the managers only", async () => {
    const at = day("2026-12-10");
    const plays = await playsOf(domain, "tp-album", maker, at);
    expect(plays).toEqual({ tracks: { "tp-1": { all: 1, month: 1 }, "tp-2": { all: 1, month: 0 } }, all: 2, month: 1, since: "2026-10-01" });
    expect(await playsOf(domain, "tp-album", owner, at)).toEqual(plays);
    for (const who of [fan, other, null]) expect(await playsOf(domain, "tp-album", who, at)).toBeNull();
});

it("keeps nothing about who listened", async () => {
    const rows = await TrackPlayModel.find({ domain }).lean();
    expect(rows.length).toBe(2);
    for (const row of rows) expect(Object.keys(row).filter((k) => !k.startsWith("_")).sort()).toEqual(["courseId", "day", "domain", "lessonId", "plays"]);
});
