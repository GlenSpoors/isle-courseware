import { NextRequest } from "next/server";
import { auth } from "@/auth";
import DomainModel from "@models/Domain";
import UserModel from "@models/User";
import { recordAcceptance, termsState } from "@/lib/terms";
import { error } from "@/services/logger";

async function who(req: NextRequest) {
    const domain: any = await (DomainModel as any).findOne({
        name: req.headers.get("domain"),
    });
    if (!domain) return { domain: null, user: null };
    const session = await auth.api.getSession({ headers: req.headers });
    const user: any = session
        ? await (UserModel as any).findOne({
              email: session.user!.email,
              domain: domain._id,
              active: true,
          })
        : null;
    return { domain, user };
}

const noStore = { headers: { "Cache-Control": "no-store" } };

/** GET: whether acceptance of the terms is asked for, the words beside the tick box, and whether this person still has to. */
export async function GET(req: NextRequest) {
    try {
        const { domain, user } = await who(req);
        if (!domain) {
            return Response.json(
                { message: "Domain not found" },
                { status: 404 },
            );
        }
        return Response.json(await termsState(domain._id, user), noStore);
    } catch (e: any) {
        error(`Could not read the terms: ${e.message}`, {});
        return Response.json(
            { message: "Something went wrong." },
            { status: 500 },
        );
    }
}

/** POST { version }: the signed-in person ticked the box for this version (asked after signing in). */
export async function POST(req: NextRequest) {
    try {
        // Only this site's own pages send JSON here.
        if (
            !req.headers.get("content-type")?.startsWith("application/json")
        ) {
            return Response.json({ message: "Bad request" }, { status: 400 });
        }
        const { domain, user } = await who(req);
        if (!domain) {
            return Response.json(
                { message: "Domain not found" },
                { status: 404 },
            );
        }
        if (!user) {
            return Response.json(
                { message: "Sign in first." },
                { status: 401 },
            );
        }
        const body = await req.json().catch(() => ({}));
        const state = await termsState(domain._id, user);
        // Nothing to accept, or already accepted: no second record.
        if (!state.required) return Response.json(state, noStore);
        if (body?.version !== state.version) {
            return Response.json(
                {
                    message:
                        "The terms have just changed. Please read them again.",
                },
                { status: 409 },
            );
        }
        await recordAcceptance({
            domain: domain._id,
            user,
            state,
            context: "sign-in",
            headers: req.headers,
        });
        return Response.json(
            { ...state, required: false, changed: false },
            noStore,
        );
    } catch (e: any) {
        error(`Could not record an acceptance: ${e.message}`, {});
        return Response.json(
            { message: "Something went wrong." },
            { status: 500 },
        );
    }
}
