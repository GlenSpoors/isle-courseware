import mongoose from "mongoose";
import SubmissionModel from "@/models/Submission";
import { MarkModel } from "@/models/Marks";
import EnrolmentModel from "@/models/Enrolment";
import { AttendanceMarkModel } from "@/models/Attendance";
import StudentRecordModel from "@/models/StudentRecord";
import QuickPostModel from "@/models/QuickPost";
import SiteEventModel from "@/models/SiteEvent";
import ConnectionModel from "@/models/Connection";
import { ReportModel } from "@/models/Report";
import OrderModel from "@/models/Order";
import ParcelModel from "@/models/Parcel";
import LeavingModel from "@/models/Leaving";
import AccountResetModel from "@/models/AccountReset";
import InvoiceModel from "@/models/Invoice";
import CourseModel from "@/models/Course";
import CommunityModel from "@/models/Community";
import UserModel from "@/models/User";
import { deleteMedia } from "@/services/medialit";
import { error } from "@/services/logger";

export const GONE = "Someone who has left";

/**
 * Payments are tax records: kept for five years (the privacy page says so) even when the account, or what was bought, is
 * deleted. A paid invoice keeps its number, amount, who paid and for what; one that was never paid goes.
 */
export async function keepInvoices(domain: mongoose.Types.ObjectId, membership: { membershipId: string; userId: string; entityId: string; entityType: string }) {
    const { membershipId } = membership;
    const one = (model: any, by: object) => model.findOne({ domain, ...by }).lean();
    if (await (InvoiceModel as any).exists({ domain, membershipId, status: "paid" })) {
        const [user, thing] = await Promise.all([
            one(UserModel, { userId: membership.userId }),
            membership.entityType === "community" ? one(CommunityModel, { communityId: membership.entityId }) : one(CourseModel, { courseId: membership.entityId }),
        ]);
        await (InvoiceModel as any).updateMany(
            { domain, membershipId, status: "paid", buyer: { $exists: false } },
            { $set: { buyer: { name: user?.name || "", email: user?.email || "" }, itemName: thing?.title || thing?.name || "" } },
        );
    }
    await (InvoiceModel as any).deleteMany({ domain, membershipId, status: { $ne: "paid" } });
}

/**
 * What the rest of deleting a user (graphql/users/helpers.ts) does not know about: coursework, marks, attendance, the student
 * record, feed posts, calendar events, delivery addresses, and every sign-in. Reports they made stay without their name.
 * Kept, as the privacy page says: paid invoices, and the records of terms accepted, content opened and copies given.
 */
export async function forgetPerson(user: any, domain: mongoose.Types.ObjectId, heir: string) {
    const who = { domain, userId: user.userId };
    const files: string[] = [];
    const [work, posts, student] = await Promise.all([
        SubmissionModel.find(who).lean() as Promise<any[]>,
        QuickPostModel.find(who).lean() as Promise<any[]>,
        StudentRecordModel.findOne(who).lean() as Promise<any>,
    ]);
    for (const w of work) for (const f of w.files || []) files.push(f.mediaId);
    for (const p of posts) for (const m of p.media || []) files.push(m.media?.mediaId);
    files.push(student?.photo?.mediaId);
    for (const id of Array.from(new Set(files.filter(Boolean)))) {
        await deleteMedia(id).catch((e: any) => error(`Could not delete a file of someone who left: ${e.message}`, { id }));
    }
    const email = String(user.email || "").toLowerCase();
    await Promise.all([
        SubmissionModel.deleteMany(who),
        (MarkModel as any).deleteMany(who),
        (EnrolmentModel as any).deleteMany(who),
        (AttendanceMarkModel as any).deleteMany(who),
        StudentRecordModel.deleteMany(who),
        QuickPostModel.deleteMany(who),
        AccountResetModel.deleteMany(who),
        SiteEventModel.deleteMany({ domain, ownerId: user.userId, visibility: { $ne: "public" } }),
        SiteEventModel.updateMany({ domain, ownerId: user.userId, visibility: "public" }, { $set: { ownerId: heir } }),
        ...(email ? [SiteEventModel.updateMany({ domain, invites: email }, { $pull: { invites: email } })] : []),
        ...(email ? [ConnectionModel.updateOne({ domain }, { $pull: { "links.$[].people": email } } as any)] : []),
        SubmissionModel.updateMany({ domain, "feedback.authorId": user.userId }, { $set: { "feedback.$[f].authorName": GONE } }, { arrayFilters: [{ "f.authorId": user.userId }] }),
        (ReportModel as any).updateMany({ domain, by: user.userId }, { $set: { by: "deleted", byName: GONE, byEmail: "" } }),
        // An order still to be sent keeps its address until it is sent.
        (OrderModel as any).updateMany({ ...who, status: { $in: ["sent", "cancelled"] } }, { $unset: { shipTo: 1 } }),
        (ParcelModel as any).updateMany(who, { $unset: { message: 1 } }),
        LeavingModel.updateMany(who, { $set: { userId: "", name: "", email: "", note: "", status: "done", decidedAt: new Date() } }),
    ]);
    await endSignIns(user._id, true);
}

/** Signs someone out everywhere and takes their password and two-step sign-in away (`all`: every way of signing in). */
export async function endSignIns(id: mongoose.Types.ObjectId, all = false) {
    const c = (name: string) => mongoose.connection.collection(name);
    const userId = { $in: [id, String(id)] } as any;
    await c("accounts").deleteMany(all ? { userId } : { userId, providerId: "credential" });
    await c("twoFactors").deleteMany({ userId });
    await c("sessions").deleteMany({ userId });
    await c("verifications").deleteMany({ value: String(id) }); // devices trusted to skip the second step
}

/** What would go or stay, in words, for whoever decides about a request to leave. */
export async function holdings(user: any, domain: mongoose.Types.ObjectId) {
    const mongo = (m: any) => m as any;
    const MembershipModel = (await import("@/models/Membership")).default;
    const who = { domain, userId: user.userId };
    const members: any[] = await mongo(MembershipModel).find(who).lean();
    const running = members.filter((m) => m.subscriptionId && m.status === "active").length;
    const [bought, made, invoices, work, posts, open] = await Promise.all([
        mongo(CourseModel).find({ domain, courseId: { $in: (user.purchases || []).map((p: any) => p.courseId) } }).select("title").lean(),
        mongo(CourseModel).countDocuments({ domain, creatorId: user.userId }),
        mongo(InvoiceModel).countDocuments({ domain, membershipId: { $in: members.map((m) => m.membershipId) }, status: "paid" }),
        mongo(SubmissionModel).countDocuments(who),
        mongo(QuickPostModel).countDocuments(who),
        mongo(OrderModel).countDocuments({ ...who, status: { $in: ["to-pack", "packed"] } }),
    ]);
    const n = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;
    const lines: string[] = [];
    if (open) lines.push(`${n(open, "order")} still to be sent: send or cancel ${open === 1 ? "it" : "them"} first`);
    if (running) lines.push(`${n(running, "subscription")} still running: cancelled when you remove them, with no refund`);
    if (bought.length) lines.push(`Access they lose: ${bought.map((b: any) => b.title).join(", ")}`);
    if (work) lines.push(`${n(work, "piece")} of coursework, with marks and feedback: deleted`);
    if (posts) lines.push(`${n(posts, "feed post")}: deleted`);
    if (made) lines.push(`${n(made, "product or blog post", "products or blog posts")} they made: moved to you, still showing`);
    if (invoices) lines.push(`${n(invoices, "paid invoice")}: kept for tax`);
    return { lines, openOrders: open as number };
}
