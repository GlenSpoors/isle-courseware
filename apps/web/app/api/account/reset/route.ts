import { NextRequest } from "next/server";
import mongoose from "mongoose";
import { UIConstants as constants } from "@courselit/common-models";
import { checkPermission } from "@courselit/utils";
import User from "@models/User";
import DomainModel, { Domain } from "@models/Domain";
import AccountResetModel from "@/models/AccountReset";
import { auth } from "@/auth";
import { endSignIns } from "@/lib/forget-person";
import { addressOf, sameSite, signInChanged } from "@/lib/account-mail";

/**
 * Someone locked out (lost phone and backup codes): a person who manages users takes the password and two-step sign-in off
 * their account (Users → the person), after checking it is really them. They then sign in with an emailed code.
 *   GET  /api/account/reset?user=<userId>   { password, twoStep, refused, resets: [{at, byName, reason}] }
 *   POST /api/account/reset {user, reason}
 * Only the owner may do it to someone who runs part of the site, and nobody to the owner.
 */
const P = constants.permissions;
const say = (message: string, status = 400) => Response.json({ message }, { status });
const lower = (v: unknown) => String(v || "").toLowerCase();

async function find(req: NextRequest, id: unknown) {
    const domain: any = await DomainModel.findOne<Domain>({ name: req.headers.get("domain") });
    if (!domain) return { error: say("Domain not found", 404) };
    const session = await auth.api.getSession({ headers: req.headers, query: { disableCookieCache: true } });
    const user: any = session ? await User.findOne({ email: session.user!.email, domain: domain._id, active: true }) : null;
    if (!user) return { error: say("Sign in first.", 401) };
    if (!checkPermission(user.permissions, [P.manageUsers])) return { error: say("Not allowed", 403) };
    const other: any = typeof id === "string" && id ? await User.findOne({ userId: id, domain: domain._id }) : null;
    if (!other) return { error: say("No such person", 404) };
    const runs = checkPermission(other.permissions, [P.manageUsers, P.manageSite, P.manageSettings]);
    const refused =
        other.userId === user.userId ? "Change your own on your profile page."
        : lower(other.email) === lower(domain.email) ? "Nobody can reset the owner’s sign-in from here."
        : runs && lower(user.email) !== lower(domain.email) ? "This person helps to run the site: only the owner can reset their sign-in."
        : "";
    return { domain, user, other, refused };
}

export async function GET(req: NextRequest) {
    const r = await find(req, req.nextUrl.searchParams.get("user"));
    if (r.error) return r.error;
    const ids = { $in: [r.other._id, String(r.other._id)] } as any;
    const [password, person, resets] = await Promise.all([
        mongoose.connection.collection("accounts").findOne({ userId: ids, providerId: "credential" }),
        mongoose.connection.collection("users").findOne({ _id: r.other._id }),
        AccountResetModel.find({ domain: r.domain._id, userId: r.other.userId }).sort({ createdAt: -1 }).limit(10).lean(),
    ]);
    return Response.json(
        { password: !!password?.password, twoStep: !!person?.twoFactorEnabled, refused: r.refused, resets: resets.map((x: any) => ({ at: x.createdAt, byName: x.byName, reason: x.reason })) },
        { headers: { "Cache-Control": "no-store" } },
    );
}

export async function POST(req: NextRequest) {
    if (!sameSite(req.headers)) return say("Not allowed", 403);
    const b = await req.json().catch(() => ({}));
    const r = await find(req, b?.user);
    if (r.error) return r.error;
    if (r.refused) return say(r.refused, 403);
    const reason = String(b?.reason ?? "").trim().slice(0, 600);
    if (!reason) return say("Say how you checked it is them (kept on their page here).");
    await AccountResetModel.create({ domain: r.domain._id, userId: r.other.userId, by: r.user.userId, byName: r.user.name || r.user.email, reason });
    await mongoose.connection.collection("users").updateOne({ _id: r.other._id }, { $set: { twoFactorEnabled: false } });
    await endSignIns(r.other._id);
    await signInChanged(r.domain, r.other, "Your password and two-step sign-in were removed by our team", addressOf(req.headers));
    return Response.json({ ok: true });
}
