import { NextRequest } from "next/server";
import { PRIVATE_HEADERS } from "@/lib/private-headers";
import { personAsking, siteOf } from "@/lib/who";

const isOwner = (email: unknown, owner: unknown) => !!owner && String(email).toLowerCase() === String(owner).toLowerCase();

/**
 * GET /api/me: who is signed in, for the person themselves and for programs beside this one that pass on the person's own cookie
 * (another service on the same address, behind the same web server). Other websites cannot read it: no cross-site access is given.
 * `owner`: this is the account the site belongs to, which is not the same as having every permission.
 */
export async function GET(req: NextRequest) {
    const domain = await siteOf(req);
    if (!domain) return Response.json({ message: "Not found" }, { status: 404, headers: PRIVATE_HEADERS });
    const user = await personAsking(req, domain, true);
    return Response.json(
        user
            ? { signedIn: true, id: user.userId, name: user.name || "", email: String(user.email).toLowerCase(), permissions: user.permissions || [], owner: isOwner(user.email, domain.email) }
            : { signedIn: false },
        { headers: PRIVATE_HEADERS },
    );
}
