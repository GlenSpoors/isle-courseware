/**
 * @jest-environment node
 */
import { NextRequest } from "next/server";
import { graphql } from "graphql";
import { auth } from "@/auth";
import { getCachedDomain, invalidateDomainCache } from "@/lib/domain-cache";
import { POST } from "../route";

jest.mock("graphql", () => ({
    ...jest.requireActual("graphql"),
    graphql: jest.fn(),
}));
// The test setup has no path for these two, so they are stood in for by name.
jest.mock("@/graphql", () => ({ __esModule: true, default: {} }), {
    virtual: true,
});
jest.mock("@/async-local-storage", () => ({ als: { enterWith: jest.fn() } }), {
    virtual: true,
});
jest.mock("@models/User", () => ({
    __esModule: true,
    default: { findOne: jest.fn() },
}));
jest.mock("@/auth", () => ({ auth: { api: { getSession: jest.fn() } } }));
jest.mock("@/lib/utils", () => ({ getAddress: () => "http://example.com" }));
jest.mock("@/lib/domain-cache", () => ({
    getCachedDomain: jest.fn(),
    invalidateDomainCache: jest.fn(),
}));

const ask = (query: string) =>
    POST(
        new NextRequest("http://example.com/api/graph", {
            method: "POST",
            headers: { domain: "main", "Content-Type": "application/json" },
            body: JSON.stringify({ query }),
        }),
    );

describe("POST /api/graph and the cached site settings", () => {
    let stored: string;
    let cached: { _id: string; name: string; value: string } | null;
    let seen: string[];

    beforeEach(() => {
        jest.clearAllMocks();
        stored = "old";
        cached = null;
        seen = [];
        (auth.api.getSession as unknown as jest.Mock).mockResolvedValue(null);
        (getCachedDomain as jest.Mock).mockImplementation(async () => {
            cached = cached || { _id: "d", name: "main", value: stored };
            return cached;
        });
        (invalidateDomainCache as jest.Mock).mockImplementation(() => {
            cached = null;
        });
        (graphql as unknown as jest.Mock).mockImplementation(
            async ({ contextValue }) => {
                seen.push(contextValue.subdomain.value);
                return { data: {} };
            },
        );
    });

    it("answers a query from the cached copy", async () => {
        await ask("query { a }");
        stored = "new";
        await ask("query { a }");

        expect(seen).toEqual(["old", "old"]);
        expect(invalidateDomainCache).not.toHaveBeenCalled();
    });

    it("starts a change from what is stored, not from the cached copy", async () => {
        await ask("query { a }");
        stored = "new";
        await ask("mutation { a }");

        expect(seen).toEqual(["old", "new"]);
    });

    it("shows what a change saved straight away", async () => {
        (graphql as unknown as jest.Mock).mockImplementationOnce(async () => {
            stored = "saved";
            return { data: {} };
        });
        await ask("mutation { a }");
        await ask("query { a }");

        expect(seen).toEqual(["saved"]);
    });
});
