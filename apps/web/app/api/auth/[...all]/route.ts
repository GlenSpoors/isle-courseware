import { als } from "@/async-local-storage";
import { getBackendAddress } from "@/app/actions";
import { getAuth } from "@/auth";
import { toNextJsHandler } from "better-auth/next-js";
import { tooManyPasswordTries } from "@/lib/password-limit";

const getHandlers = (baseURL: string) => toNextJsHandler(getAuth(baseURL));

// This is needed to prevent creating URLs like https://0.0.0.0:3000/api/auth/sign-in/sso
export const rewriteAuthRequestOrigin = async (req: Request) => {
    const publicOrigin = await getBackendAddress(req.headers);
    const currentUrl = new URL(req.url);

    if (currentUrl.origin === publicOrigin) {
        return req;
    }

    const rewrittenUrl = new URL(
        `${currentUrl.pathname}${currentUrl.search}`,
        publicOrigin,
    );

    return new Request(rewrittenUrl, req);
};

// Sign-in providers are set up on the dashboard (which stores them itself): nobody adds or changes one from outside.
const CLOSED =
    /\/sso\/+(register|update-provider|delete-provider|request-domain-verification|verify-domain)(\/|$)/i;
const closed = (req: Request) => CLOSED.test(new URL(req.url).pathname);

export const POST = async (req: Request) => {
    if (closed(req)) return new Response(null, { status: 404 });
    if (await tooManyPasswordTries(req)) {
        return Response.json(
            {
                message:
                    "Too many tries. Wait a quarter of an hour, or sign in with an emailed code.",
            },
            { status: 429 },
        );
    }
    const rewrittenReq = await rewriteAuthRequestOrigin(req);
    const handlers = getHandlers(new URL(rewrittenReq.url).origin);
    const map = new Map();
    map.set("domain", req.headers.get("domain"));
    map.set("domainId", req.headers.get("domainId"));
    return als.run(map, () => handlers.POST(rewrittenReq));
};

export const GET = async (req: Request) => {
    if (closed(req)) return new Response(null, { status: 404 });
    const rewrittenReq = await rewriteAuthRequestOrigin(req);
    const handlers = getHandlers(new URL(rewrittenReq.url).origin);
    const map = new Map();
    map.set("domain", req.headers.get("domain"));
    map.set("domainId", req.headers.get("domainId"));
    return als.run(map, () => handlers.GET(rewrittenReq));
};
