import { NextRequest } from "next/server";
import { PUBLIC_HEADERS, publicPosts } from "@/lib/public-info";
import { siteOf } from "@/lib/who";

/** GET /api/public/posts?count=10: the newest public posts (at most 50), for anyone. */
export async function GET(req: NextRequest) {
    const domain = await siteOf(req);
    if (!domain) return Response.json({ message: "Not found" }, { status: 404, headers: PUBLIC_HEADERS });
    const count = req.nextUrl.searchParams.get("count");
    return Response.json({ posts: await publicPosts(domain._id, count === null ? 10 : Number(count)) }, { headers: PUBLIC_HEADERS });
}
