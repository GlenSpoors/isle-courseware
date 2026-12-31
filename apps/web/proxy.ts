import { NextResponse, type NextRequest } from "next/server";
import { getBackendAddress } from "@/app/actions";
import { auth } from "./auth";
import { COURSE_VIEWER_CURRENT_URL_HEADER } from "./lib/course-viewer-session-params";
import { allowedPicture } from "./lib/image-hosts";

// Set below for the pages behind this; whatever a visitor sends under these names is dropped.
const OWN_HEADERS = [
    "domain",
    "domainid",
    "domainemail",
    "domaintitle",
    "hidecourselitbranding",
    "ssotrusteddomain",
];

export async function proxy(request: NextRequest) {
    if (request.nextUrl.pathname === "/_next/image") {
        return allowedPicture(
            request.nextUrl.searchParams.get("url"),
            request.headers.get("host"),
        )
            ? NextResponse.next()
            : new Response("This picture's address is not allowed.", {
                  status: 400,
              });
    }

    const requestHeaders = request.headers;
    OWN_HEADERS.forEach((name) => requestHeaders.delete(name));
    const forwardedProto = request.headers.get("x-forwarded-proto");

    if (!forwardedProto && request.nextUrl.protocol) {
        requestHeaders.set(
            "x-forwarded-proto",
            request.nextUrl.protocol.replace(":", ""),
        );
    }

    // Inbound email is addressed to a shared reply domain. Its tenant is
    // resolved from the opaque reply token, not the request host.
    if (request.nextUrl.pathname.startsWith("/api/inbound-email/")) {
        return NextResponse.next({
            request: {
                headers: requestHeaders,
            },
        });
    }

    if (/^\/(course|media)\//.test(request.nextUrl.pathname)) {
        requestHeaders.set(
            COURSE_VIEWER_CURRENT_URL_HEADER,
            `${request.nextUrl.pathname}${request.nextUrl.search}`,
        );
    }

    const backend = await getBackendAddress(requestHeaders);

    if (request.nextUrl.pathname === "/healthy") {
        return Response.json({ success: true });
    }

    try {
        const response = await fetch(`${backend}/verify-domain`);

        if (!response.ok) {
            throw new Error();
        }

        const resp = await response.json();

        requestHeaders.set("domain", resp.domain);
        requestHeaders.set("domainId", resp.domainId);
        requestHeaders.set("domainTitle", resp.domainTitle || "");
        requestHeaders.set(
            "hideCourseLitBranding",
            resp.hideCourseLitBranding || false,
        );
        if (resp.ssoTrustedDomain) {
            requestHeaders.set("ssoTrustedDomain", resp.ssoTrustedDomain);
        }

        if (request.nextUrl.pathname === "/favicon.ico") {
            try {
                if (resp.logo) {
                    const response = await fetch(resp.logo);
                    if (response.ok) {
                        const blob = await response.blob();
                        return new NextResponse(blob, {
                            headers: {
                                "content-type": "image/webp",
                            },
                        });
                    } else {
                        return NextResponse.rewrite(
                            new URL(`/default-favicon.ico`, request.url),
                        );
                    }
                } else {
                    return NextResponse.rewrite(
                        new URL(`/default-favicon.ico`, request.url),
                    );
                }
            } catch (err) {
                return NextResponse.rewrite(
                    new URL(`/default-favicon.ico`, request.url),
                );
            }
        }

        if (request.nextUrl.pathname.startsWith("/dashboard")) {
            const session = await auth.api.getSession({
                headers: requestHeaders,
            });
            if (!session) {
                return NextResponse.redirect(
                    new URL(
                        `/login?redirect=${encodeURIComponent(
                            request.nextUrl.pathname,
                        )}`,
                        request.url,
                    ),
                );
            }
        }

        return NextResponse.next({
            request: {
                headers: requestHeaders,
            },
        });
    } catch (err) {
        console.error(`Could not prepare a request: ${err.message}`);
        return Response.json(
            { success: false, error: "Not found" },
            { status: 404 },
        );
    }
}

export const config = {
    matcher: [
        "/",
        "/favicon.ico",
        // every /api address except the two that take files far over the proxy's 10 MB (lib/large-body.ts does its part for them)
        "/api/((?!media/to-mp3|copy-find).*)",
        "/healthy",
        "/course/:path*",
        "/media/:path*",
        "/dashboard/:path*",
        "/_next/image",
    ],
};
