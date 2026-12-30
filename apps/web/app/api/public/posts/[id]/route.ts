import { NextRequest } from "next/server";
import { PUBLIC_HEADERS, publicPost } from "@/lib/public-info";
import { siteOf } from "@/lib/who";

/** GET /api/public/posts/<id>: one public post with its words; a limited post gives only its opening. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const domain = await siteOf(req);
    const post = domain ? await publicPost(domain._id, (await params).id) : null;
    return post
        ? Response.json({ post }, { headers: PUBLIC_HEADERS })
        : Response.json({ message: "Not found" }, { status: 404, headers: PUBLIC_HEADERS });
}
