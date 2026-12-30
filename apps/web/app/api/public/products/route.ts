import { NextRequest } from "next/server";
import { idsIn, PUBLIC_HEADERS, publicProducts } from "@/lib/public-info";
import { siteOf } from "@/lib/who";

/** GET /api/public/products, or ?ids=a,b: products on sale with their prices, for anyone. */
export async function GET(req: NextRequest) {
    const domain = await siteOf(req);
    if (!domain) return Response.json({ message: "Not found" }, { status: 404, headers: PUBLIC_HEADERS });
    const ids = req.nextUrl.searchParams.get("ids");
    return Response.json({ products: await publicProducts(domain, ids === null ? null : idsIn(ids)) }, { headers: PUBLIC_HEADERS });
}
