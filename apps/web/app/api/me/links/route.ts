import { NextRequest } from "next/server";
import { linksFor } from "@/lib/connections";
import { PRIVATE_HEADERS } from "@/lib/private-headers";
import { personAsking, siteOf } from "@/lib/who";

/** GET /api/me/links: the extra menu links (Connections page) the signed-in person is to see. */
export async function GET(req: NextRequest) {
    const domain = await siteOf(req);
    const user = domain ? await personAsking(req, domain) : null;
    return Response.json({ links: user ? await linksFor(domain._id, user) : [] }, { headers: PRIVATE_HEADERS });
}
