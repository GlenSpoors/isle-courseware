import { NextRequest } from "next/server";
import schema from "@/graphql";
import { graphql } from "graphql";
import { getAddress } from "@/lib/utils";
import User from "@models/User";
import { auth } from "@/auth";
import { als } from "@/async-local-storage";
import { getCachedDomain, invalidateDomainCache } from "@/lib/domain-cache";
import { queryRefusal } from "@/lib/graph-limits";
import { visitorAddress } from "@/lib/throttle";

async function updateLastActive(user: any) {
    const dateNow = new Date();
    dateNow.setUTCHours(0, 0, 0, 0);
    const userLastActiveDate = new Date(user.updatedAt);
    userLastActiveDate.setUTCHours(0, 0, 0, 0);

    if (dateNow.getTime() > userLastActiveDate.getTime()) {
        user.updatedAt = new Date();
        await user.save();
    }
}

export async function POST(req: NextRequest) {
    const domainName = req.headers.get("domain");
    if (!domainName) {
        return Response.json(
            { errors: [{ message: "Domain header is missing" }] },
            { status: 400 },
        );
    }

    if (Number(req.headers.get("content-length") || 0) > 4_000_000) {
        return Response.json(
            { errors: [{ message: "This request is too large." }] },
            { status: 413 },
        );
    }

    const [domain, session, body] = await Promise.all([
        getCachedDomain(domainName),
        auth.api.getSession({ headers: req.headers }),
        req.json(),
    ]);

    if (!domain) {
        return Response.json(
            { errors: [{ message: "Domain not found" }] },
            { status: 404 },
        );
    }

    if (!body.hasOwnProperty("query")) {
        return Response.json({ error: "Query is missing" }, { status: 400 });
    }

    const map = new Map();
    map.set("domain", domainName);
    map.set("domainId", req.headers.get("domainId") || domain._id.toString());
    als.enterWith(map);

    let user;
    if (session) {
        user = await User.findOne({
            email: session.user!.email,
            domain: domain._id,
            active: true,
        });

        if (user) {
            updateLastActive(user);
        }
    }

    let query, variables;
    if (typeof body.query === "string") {
        query = body.query;
        variables = body.variables;
    } else {
        query = body.query.query;
        variables = body.query.variables;
    }
    const refusal = queryRefusal(query, !!user);
    if (refusal) {
        return Response.json(
            { errors: [{ message: refusal }] },
            { status: 400 },
        );
    }

    // A change must start from what the database holds, and be seen at once afterwards. The cached copy of the
    // site can be a minute old: it would refuse a price straight after the payment keys are saved, or publish an
    // old header over a newer one.
    const changes = /\bmutation\b/.test(query);
    if (changes) {
        invalidateDomainCache(domainName);
    }

    const hostname = req.headers.get("host") || "";
    const protocol = req.headers.get("x-forwarded-proto") || "http";
    const contextValue = {
        user,
        subdomain: changes
            ? (await getCachedDomain(domainName)) || domain
            : domain,
        address: getAddress(hostname, protocol),
        ip: visitorAddress(req.headers),
        userAgent: req.headers.get("user-agent") || "",
    };
    const response = await graphql({
        schema,
        source: query,
        rootValue: null,
        contextValue,
        variableValues: variables,
    });
    if (changes) {
        invalidateDomainCache(domainName);
    }
    return Response.json(response);
}
