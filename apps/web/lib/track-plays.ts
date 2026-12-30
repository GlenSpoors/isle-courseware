/**
 * Plays of music and other sound : how often each track was listened to, for whoever made the product and
 * the site's managers. Only a number a day is kept. The players say when a track has been heard (components/public/use-play-counter.ts);
 * here it is checked that the person may hear it. The maker's and the managers' own listening is not counted.
 */
import mongoose from "mongoose";
import { UIConstants } from "@courselit/common-models";
import { checkPermission } from "@courselit/utils";
import CourseModel from "@/models/Course";
import LessonModel from "@/models/Lesson";
import TrackPlayModel from "@/models/TrackPlay";
import { throttled } from "@/lib/throttle";

/** The same listener can add a play of the same track at most this often. */
export const REPEAT_MS = 15 * 1000;
const PER_HOUR = 240;

type Listener = { userId: string; permissions?: string[]; purchases?: { courseId: string }[] } | null | undefined;
type Product = { creatorId: string; mentors?: string[] };

export const maySeePlays = (course: Product, user: Listener) =>
    !!user &&
    (course.creatorId === user.userId ||
        checkPermission(user.permissions ?? [], [UIConstants.permissions.manageAnyCourse]));

export const dayOf = (at: Date) => at.toISOString().slice(0, 10);

/** Counts one play. False when it is not one to count. */
export async function countPlay(domain: mongoose.Types.ObjectId, lessonId: string, user: Listener, address: string, at = new Date()) {
    const lesson: any = await (LessonModel as any)
        .findOne({ domain, lessonId, type: "audio", published: true })
        .select("courseId requiresEnrollment")
        .lean();
    if (!lesson) return false;
    const course: any = await (CourseModel as any)
        .findOne({ domain, courseId: lesson.courseId })
        .select("creatorId mentors")
        .lean();
    if (!course || maySeePlays(course, user)) return false;
    const has = !!user?.purchases?.some((p) => p.courseId === lesson.courseId) || !!(user && course.mentors?.includes(user.userId));
    if (lesson.requiresEnrollment && !has) return false;
    const who = user ? user.userId : address;
    if (throttled(`play:${who}:${lessonId}`, 1, REPEAT_MS) || throttled(`plays:${who}`, PER_HOUR)) return false;
    await TrackPlayModel.updateOne(
        { domain, lessonId, day: dayOf(at) },
        { $inc: { plays: 1 }, $set: { courseId: lesson.courseId } },
        { upsert: true },
    );
    return true;
}

export interface Plays {
    /** Each track of the product, in all and in the last 30 days (tracks nobody has played are left out). */
    tracks: Record<string, { all: number; month: number }>;
    all: number;
    month: number;
    /** The first day with a play, or empty. */
    since: string;
}

/** A product's plays, or null when this person may not see them. */
export async function playsOf(domain: mongoose.Types.ObjectId, courseId: string, user: Listener, at = new Date()): Promise<Plays | null> {
    const course: any = await (CourseModel as any).findOne({ domain, courseId }).select("creatorId").lean();
    if (!course || !maySeePlays(course, user)) return null;
    return sumPlays(await TrackPlayModel.find({ domain, courseId }).lean(), at);
}

/** The days added up. */
export function sumPlays(rows: { lessonId: string; day: string; plays: number }[], at = new Date()): Plays {
    const from = dayOf(new Date(at.getTime() - 29 * 24 * 3600e3));
    const out: Plays = { tracks: {}, all: 0, month: 0, since: "" };
    for (const row of rows) {
        const track = (out.tracks[row.lessonId] ??= { all: 0, month: 0 });
        track.all += row.plays;
        out.all += row.plays;
        if (row.day >= from) {
            track.month += row.plays;
            out.month += row.plays;
        }
        if (!out.since || row.day < out.since) out.since = row.day;
    }
    return out;
}
