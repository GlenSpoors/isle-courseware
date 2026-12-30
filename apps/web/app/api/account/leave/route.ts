import { NextRequest } from "next/server";
import { UIConstants as constants } from "@courselit/common-models";
import { checkPermission } from "@courselit/utils";
import User from "@models/User";
import DomainModel, { Domain } from "@models/Domain";
import LeavingModel from "@/models/Leaving";
import { als } from "@/async-local-storage";
import { auth } from "@/auth";
import { deleteUser } from "@/graphql/users/logic";
import { holdings } from "@/lib/forget-person";
import { accountMail, addressOf, ownerAddress, sameSite } from "@/lib/account-mail";
import { error } from "@/services/logger";

/**
 * Asking to leave: a member asks for their account to be deleted (My profile → Leaving), and someone who manages users decides
 * (Users page). Nothing goes until then.
 *   GET    /api/account/leave            { at, owner }   my waiting request; owner = the site's owner, who cannot leave
 *   POST   /api/account/leave {note}     ask
 *   DELETE /api/account/leave            take it back
 *   GET    /api/account/leave?all=1      what is waiting, with what each person has here (people who manage users)
 *   PATCH  /api/account/leave {id, action: remove | decline, note}
 */
const say = (message: string, status = 400) => Response.json({ message }, { status });
const noStore = { headers: { "Cache-Control": "no-store" } };

async function who(req: NextRequest) {
    const domain: any = await DomainModel.findOne<Domain>({ name: req.headers.get("domain") });
    if (!domain) return { error: say("Domain not found", 404) };
    const session = await auth.api.getSession({ headers: req.headers, query: { disableCookieCache: true } });
    const user: any = session ? await User.findOne({ email: session.user!.email, domain: domain._id, active: true }) : null;
    if (!user) return { error: say("Sign in first.", 401) };
    if (req.method !== "GET" && !sameSite(req.headers)) return { error: say("Not allowed", 403) };
    return { domain, user, manager: checkPermission(user.permissions, [constants.permissions.manageUsers]), owner: String(user.email).toLowerCase() === String(domain.email).toLowerCase() };
}
const waiting = (r: any) => LeavingModel.findOne({ domain: r.domain._id, userId: r.user.userId, status: "waiting" });

export async function GET(req: NextRequest) {
    const r = await who(req);
    if (r.error) return r.error;
    if (req.nextUrl.searchParams.get("all") !== "1") {
        const mine: any = await waiting(r);
        return Response.json({ at: mine?.createdAt || null, owner: r.owner }, noStore);
    }
    if (!r.manager) return say("Not allowed", 403);
    const list: any[] = await LeavingModel.find({ domain: r.domain._id, status: "waiting" }).sort({ createdAt: 1 }).limit(100).lean();
    const requests = await Promise.all(
        list.map(async (l) => {
            const person = await User.findOne({ domain: r.domain._id, userId: l.userId });
            const has = person ? await holdings(person, r.domain._id) : { lines: [], openOrders: 0 };
            return { id: String(l._id), userId: l.userId, name: l.name, email: l.email, note: l.note, at: l.createdAt, has: has.lines, blocked: has.openOrders > 0, self: l.userId === r.user.userId };
        }),
    );
    return Response.json({ requests }, noStore);
}

export async function POST(req: NextRequest) {
    const r = await who(req);
    if (r.error) return r.error;
    if (r.owner) return say("This account owns the site, so it cannot leave.");
    if (await waiting(r)) return say("You have asked already. We will email you when it is done.");
    const lately = await LeavingModel.countDocuments({ domain: r.domain._id, userId: r.user.userId, createdAt: { $gt: new Date(Date.now() - 24 * 3600e3) } });
    if (lately >= 4) return say("Please try again tomorrow, or write to us.", 429);
    const b = await req.json().catch(() => ({}));
    const note = String(b?.note ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, 1000);
    await LeavingModel.create({ domain: r.domain._id, userId: r.user.userId, name: r.user.name || "", email: r.user.email, note });
    const site = r.domain.settings?.title || r.domain.name, base = addressOf(req.headers);
    // The owner's email names no one: an email cannot be emptied later.
    await accountMail({
        domain: r.domain,
        to: ownerAddress(r.domain),
        subject: `Someone has asked to leave ${site}`,
        lines: ["A member has asked for their account to be deleted. Nothing is removed until you decide.", "The Users page shows who it is, what they have here, and two buttons: Remove them, or Decline with a note."],
        link: { url: `${base}/dashboard/users`, text: "Open the Users page" },
    });
    await accountMail({
        domain: r.domain,
        to: r.user.email,
        subject: `Your request to leave ${site}`,
        lines: [`Hello${r.user.name ? " " + r.user.name : ""},`, "We have your request to delete your account. We will email you when it is done.", "Changed your mind? Take the request back on your profile page while it waits. If you did not ask for this, take it back there and change how you sign in."],
        link: { url: `${base}/dashboard/profile`, text: "Open my profile" },
    });
    return Response.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
    const r = await who(req);
    if (r.error) return r.error;
    const mine: any = await waiting(r);
    if (!mine) return say("There is no request waiting.", 404);
    // Kept as declined, without words, so asking and taking back over and over still meets the daily limit.
    Object.assign(mine, { status: "declined", decidedAt: new Date(), note: "" });
    await mine.save();
    return Response.json({ ok: true });
}

export async function PATCH(req: NextRequest) {
    const r = await who(req);
    if (r.error) return r.error;
    if (!r.manager) return say("Not allowed", 403);
    const b = await req.json().catch(() => ({}));
    if (typeof b?.id !== "string" || !/^[a-f0-9]{24}$/.test(b.id)) return say("Bad request");
    const ask: any = await LeavingModel.findOne({ _id: b.id, domain: r.domain._id, status: "waiting" });
    if (!ask) return say("It is not waiting any more.", 404);
    const note = String(b.note ?? "").trim().slice(0, 2000);
    const { email, name, userId } = ask;
    const site = r.domain.settings?.title || r.domain.name, hello = `Hello${name ? " " + name : ""},`;
    if (b.action === "decline") {
        if (!note) return say("Say why: they are emailed your words.");
        Object.assign(ask, { status: "declined", decidedAt: new Date() });
        await ask.save();
        await accountMail({ domain: r.domain, to: email, subject: `Your request to leave ${site}`, lines: [hello, "About your request to delete your account:", note] });
        return Response.json({ ok: true });
    }
    if (b.action !== "remove") return say("Bad request");
    const person: any = await User.findOne({ domain: r.domain._id, userId });
    if (person) {
        if ((await holdings(person, r.domain._id)).openOrders) return say("They have an order still to be sent. Send or cancel it first (Orders).");
        const map = new Map([["domain", r.domain.name], ["domainId", String(r.domain._id)]]);
        try {
            await als.run(map, () => deleteUser(userId, { user: r.user, subdomain: r.domain, address: addressOf(req.headers) } as any));
        } catch (e: any) {
            error(`Could not remove someone who asked to leave: ${e.message}`, {});
            return say(`Not finished: ${e.message}. Try again; the request is still here.`, 500);
        }
    }
    await LeavingModel.updateOne({ _id: ask._id }, { $set: { userId: "", name: "", email: "", note: "", status: "done", decidedAt: new Date() } });
    await accountMail({
        domain: r.domain,
        to: email,
        subject: `You have left ${site}`,
        lines: [hello, "It is done: your account has been deleted, with your coursework, posts and personal details. Records we must keep by law, such as paid invoices, stay for as long as our privacy page says.", ...(note ? [note] : []), "Thank you for being here. You are welcome back any time."],
    });
    return Response.json({ ok: true });
}
