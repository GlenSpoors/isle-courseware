import { NextRequest } from "next/server";
import { PRIVATE_HEADERS } from "@/lib/private-headers";
import { idsIn, ownedAmong } from "@/lib/public-info";
import { personAsking, siteOf } from "@/lib/who";

/** GET /api/me/products?ids=a,b: which of these products the signed-in person has. */
export async function GET(req: NextRequest) {
    const domain = await siteOf(req);
    const user = domain ? await personAsking(req, domain, true) : null;
    if (!user) return Response.json({ message: "Not signed in" }, { status: 401, headers: PRIVATE_HEADERS });
    const owned = await ownedAmong(domain._id, user.userId, idsIn(req.nextUrl.searchParams.get("ids")));
    return Response.json({ owned }, { headers: PRIVATE_HEADERS });
}
