import { NextRequest } from "next/server";
import DomainModel from "@models/Domain";
import User from "@models/User";
import { auth } from "@/auth";
import { getBackendAddress } from "@/app/actions";

export const siteOf = (req: NextRequest): Promise<any> =>
    (DomainModel as any).findOne({ name: req.headers.get("domain") });

/**
 * The signed-in, active person asking, or null. `fresh`: the sign-in is looked up in the database, not in the copy the browser
 * keeps for five minutes, so one that has been ended counts as ended at once.
 */
export async function personAsking(req: NextRequest, domain: any, fresh = false): Promise<any> {
    const session = await auth.api.getSession({
        headers: req.headers,
        ...(fresh ? { query: { disableCookieCache: true } } : {}),
    });
    if (!session?.user?.email) return null;
    return await User.findOne({ email: session.user.email, domain: domain._id, active: true });
}

/** A change sent as JSON from this site's own pages; anything another website could make a browser send is refused. */
export async function fromOwnPage(req: NextRequest): Promise<boolean> {
    if (!req.headers.get("content-type")?.startsWith("application/json")) return false;
    const origin = req.headers.get("origin");
    return !origin || origin === (await getBackendAddress(req.headers));
}
