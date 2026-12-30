import { NextRequest } from "next/server";
import { getBackendAddress } from "@/app/actions";

// The addresses that take large files (proxy.ts leaves them out of its matcher) are not seen by the proxy, because it keeps at most 10 MB
// of a request's body. So they do the proxy's part themselves: the site comes from the host, never from headers the browser sent.
const OWN_HEADERS = ["domain", "domainid", "domainemail", "domaintitle", "hidecourselitbranding", "ssotrusteddomain"];

/** The request's headers as the proxy would pass them on, or null when there is no such site. */
export async function siteHeaders(req: NextRequest): Promise<Headers | null> {
    const h = new Headers(req.headers);
    OWN_HEADERS.forEach((n) => h.delete(n));
    if (!h.get("x-forwarded-proto")) h.set("x-forwarded-proto", req.nextUrl.protocol.replace(":", ""));
    try {
        const r = await fetch(`${await getBackendAddress(h)}/verify-domain`);
        if (!r.ok) return null;
        const d = await r.json();
        h.set("domain", d.domain);
        h.set("domainId", d.domainId);
        return h;
    } catch {
        return null;
    }
}
