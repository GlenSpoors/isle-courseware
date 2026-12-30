import { NextRequest } from "next/server";
import { als } from "@/async-local-storage";
import { auth, MIN_PASSWORD_LENGTH } from "@/auth";
import { error } from "@/services/logger";
import DomainModel from "@models/Domain";
import { addressOf, signInChanged } from "@/lib/account-mail";

/**
 * The optional password of the signed-in person:
 *   GET    { hasPassword }
 *   POST   { password, currentPassword? }   set or change it
 *   DELETE { currentPassword? }             remove it (emailed codes still work)
 * Changing it asks for the current password, or a sign-in made in the last hour (how a forgotten one is replaced:
 * sign in with a code). Setting the first one asks for a recent sign-in too, so a computer left signed in for weeks
 * cannot be given a password by someone else. Other devices are signed out when it changes.
 */
const FRESH_MS = 60 * 60 * 1000;
const SIGN_IN_AGAIN =
    "For safety, log out and sign in again with an emailed code, then try this within an hour.";

const say = (message: string, status: number) =>
    Response.json({ message }, { status });

async function handle(
    req: NextRequest,
    work: (context: any, session: any, account: any) => Promise<Response>,
) {
    const map = new Map();
    map.set("domain", req.headers.get("domain"));
    map.set("domainId", req.headers.get("domainId"));
    return als.run(map, async () => {
        try {
            const session = await auth.api.getSession({
                headers: req.headers,
                query: { disableCookieCache: true },
            });
            if (!session) return say("Sign in first.", 401);
            const context = await auth.$context;
            const accounts = await context.internalAdapter.findAccounts(
                session.user.id,
            );
            const account = accounts.find(
                (a: any) => a.providerId === "credential" && a.password,
            );
            return await work(context, session, account);
        } catch (e: any) {
            error(`Could not handle a password: ${e.message}`, {});
            return say("Something went wrong", 500);
        }
    });
}

// A page of another site cannot send these on a person's behalf.
const sameSite = (req: NextRequest) => {
    const origin = req.headers.get("origin");
    const host = req.headers.get("host");
    try {
        return !!origin && new URL(origin).host === host;
    } catch {
        return false;
    }
};

async function allowed(context: any, session: any, account: any, current: unknown) {
    if (
        Date.now() - new Date(session.session.createdAt).getTime() <
        FRESH_MS
    ) {
        return true;
    }
    if (!account || typeof current !== "string" || !current) return false;
    return context.password.verify({
        hash: account.password,
        password: current,
    });
}

async function signOutOthers(context: any, session: any) {
    const sessions = await context.internalAdapter.listSessions(
        session.user.id,
    );
    for (const other of sessions) {
        if (other.token !== session.session.token) {
            await context.internalAdapter.deleteSession(other.token);
        }
    }
}

async function tell(req: NextRequest, session: any, what: string) {
    const domain = await (DomainModel as any).findOne({ name: req.headers.get("domain") });
    await signInChanged(domain, session.user, what, addressOf(req.headers));
}

export async function GET(req: NextRequest) {
    return handle(req, async (_context, _session, account) =>
        Response.json(
            { hasPassword: !!account },
            { headers: { "Cache-Control": "no-store" } },
        ),
    );
}

export async function POST(req: NextRequest) {
    if (!sameSite(req)) return say("Not allowed", 403);
    const body = await req.json().catch(() => ({}));
    const password = body?.password;
    if (
        typeof password !== "string" ||
        password.length < MIN_PASSWORD_LENGTH ||
        password.length > 128
    ) {
        return say(
            `Use ${MIN_PASSWORD_LENGTH} to 128 characters. A few unrelated words work well.`,
            400,
        );
    }
    return handle(req, async (context, session, account) => {
        if (!(await allowed(context, session, account, body.currentPassword))) {
            return say(
                account ? "The current password is not right. " + SIGN_IN_AGAIN : SIGN_IN_AGAIN,
                403,
            );
        }
        const hash = await context.password.hash(password);
        if (account) {
            await context.internalAdapter.updatePassword(session.user.id, hash);
        } else {
            await context.internalAdapter.linkAccount({
                userId: session.user.id,
                providerId: "credential",
                accountId: session.user.id,
                password: hash,
            });
        }
        await signOutOthers(context, session);
        await tell(req, session, account ? "Your password was changed" : "A password was added");
        return Response.json({ hasPassword: true });
    });
}

export async function DELETE(req: NextRequest) {
    if (!sameSite(req)) return say("Not allowed", 403);
    const body = await req.json().catch(() => ({}));
    return handle(req, async (context, session, account) => {
        if (!account) return Response.json({ hasPassword: false });
        if (!(await allowed(context, session, account, body?.currentPassword))) {
            return say("The current password is not right. " + SIGN_IN_AGAIN, 403);
        }
        await context.internalAdapter.deleteAccount(account.id);
        await tell(req, session, "Your password was removed");
        return Response.json({ hasPassword: false });
    });
}
