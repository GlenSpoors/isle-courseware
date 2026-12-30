import { NextRequest } from "next/server";
import { auth } from "@/auth";
import DomainModel, { Domain } from "@models/Domain";
import UserModel from "@models/User";
import { visitorAddress } from "@/lib/throttle";
import { countPlay, playsOf } from "@/lib/track-plays";

async function who(req: NextRequest) {
    const domain: any = await DomainModel.findOne<Domain>({ name: req.headers.get("domain") });
    if (!domain) return { domain: null, user: null };
    const session = await auth.api.getSession({ headers: req.headers });
    const user: any = session?.user?.email
        ? await UserModel.findOne({ email: session.user.email, domain: domain._id, active: true })
        : null;
    return { domain, user };
}

/** POST { lessonId }: a track has been heard (lib/track-plays.ts). Always answers the same, whether or not it counted. */
export async function POST(req: NextRequest) {
    const body = await req.json().catch(() => null);
    const lessonId = typeof body?.lessonId === "string" ? body.lessonId.slice(0, 100) : "";
    const { domain, user } = await who(req);
    if (domain && lessonId) await countPlay(domain._id, lessonId, user, visitorAddress(req.headers));
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

/** GET ?courseId=: the product's plays, for whoever made it and the site's managers. */
export async function GET(req: NextRequest) {
    const { domain, user } = await who(req);
    const plays = domain && user ? await playsOf(domain._id, req.nextUrl.searchParams.get("courseId") ?? "", user) : null;
    return plays
        ? Response.json(plays, { headers: { "Cache-Control": "no-store" } })
        : Response.json({ message: "Not found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
}
