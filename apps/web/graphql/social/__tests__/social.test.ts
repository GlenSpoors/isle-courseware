/**
 * @jest-environment node
 */
import {
    isLocked,
    lockConfig,
    lockOldAccounts,
    lockSecret,
    openConfig,
    openSecret,
    postToBluesky,
    postToFacebook,
    postToLinkedIn,
    postToInstagram,
    runShares,
    shareText,
} from "@courselit/common-logic";
import { cancelShare, previewOf, retryShare, shareBlog } from "../logic";
import { isFreshUpload } from "@/lib/fresh-upload";

const preview = {
    title: "Octocrab and Octopoid",
    summary: "Here's a couple of sketches of some characters from Io, my Supernatural Fantasy Roleplaying Game. ".repeat(8),
    link: "https://www.example.com/blog/octocrab/abc",
    imageUrl: "https://files.example.com/p/x/main.jpg",
};

const json = (body: any, ok = true, headers: Record<string, string> = {}) => ({
    ok,
    status: ok ? 200 : 400,
    json: async () => body,
    text: async () => JSON.stringify(body),
    headers: { get: (k: string) => headers[k.toLowerCase()] ?? null },
    arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
});

describe("the words that go with a shared post", () => {
    it("keep within each place's limit, with the link on places that show no link card", () => {
        const b = shareText(preview, "bluesky");
        expect(b.length).toBeLessThanOrEqual(300);
        expect(b.startsWith("Octocrab and Octopoid\n\n")).toBe(true);
        expect(b.endsWith("…")).toBe(true);
        expect(b).not.toContain("https://");
        const l = shareText(preview, "linkedin");
        expect(l.endsWith(preview.link)).toBe(true);
        expect(l).not.toContain(preview.summary); // a piece of the post, never all of it
    });
    it("reads the plain words and the first picture from a post written in the editor", () => {
        const doc = JSON.stringify({
            type: "doc",
            content: [
                { type: "paragraph", content: [{ type: "text", text: "First " }, { type: "text", text: "words", marks: [{ type: "bold" }] }] },
                { type: "image", attrs: { src: "http://f/x.jpg" } },
                { type: "paragraph", content: [{ type: "text", text: "More." }] },
            ],
        });
        expect(previewOf(doc)).toEqual({ summary: "First words More.", image: "http://f/x.jpg" });
    });
});

describe("posting", () => {
    it("to Bluesky: signs in, uploads the picture, posts a link card with a clickable link", async () => {
        const calls: any[] = [];
        const fetchFn = jest.fn(async (url: string, init?: any) => {
            calls.push([url, init]);
            if (url.endsWith("createSession")) return json({ accessJwt: "jwt", did: "did:plc:abc" });
            if (url === preview.imageUrl) return json({}, true, { "content-type": "image/jpeg" });
            if (url.endsWith("uploadBlob")) return json({ blob: { $type: "blob", ref: { $link: "x" } } });
            return json({ uri: "at://did:plc:abc/app.bsky.feed.post/3k" });
        });
        const url = await postToBluesky({ platform: "bluesky", handle: "me.bsky.social", appPassword: "pw" }, "Hello https://e.com/x", preview, fetchFn as any);
        expect(url).toBe("https://bsky.app/profile/did:plc:abc/post/3k");
        const create = calls.find((c) => c[0].endsWith("createRecord"));
        const sent = JSON.parse(create[1].body);
        expect(sent.repo).toBe("did:plc:abc");
        expect(sent.record.embed.external).toMatchObject({ uri: preview.link, title: preview.title });
        expect(sent.record.embed.external.thumb).toBeTruthy();
        expect(sent.record.facets[0]).toMatchObject({ index: { byteStart: 6, byteEnd: 21 } });
        expect(create[1].headers.authorization).toBe("Bearer jwt");
    });
    it("to Bluesky: a failed picture still posts; a refused sign-in is an error", async () => {
        const ok = jest.fn(async (url: string) => {
            if (url.endsWith("createSession")) return json({ accessJwt: "j", did: "d" });
            if (url === preview.imageUrl) throw new Error("no route");
            return json({ uri: "at://d/app.bsky.feed.post/1" });
        });
        await expect(postToBluesky({ platform: "bluesky", handle: "h", appPassword: "p" }, "t", preview, ok as any)).resolves.toContain("/post/1");
        const bad = jest.fn(async () => json({ error: "AuthenticationRequired" }, false));
        await expect(postToBluesky({ platform: "bluesky", handle: "h", appPassword: "p" }, "t", preview, bad as any)).rejects.toThrow(/Bluesky sign-in/);
    });
    it("to Facebook and LinkedIn with the details saved", async () => {
        const fb = jest.fn(async () => json({ id: "123_456" }));
        expect(await postToFacebook({ platform: "facebook", pageId: "123", pageToken: "tok" }, "Hi", preview, fb as any)).toBe("https://www.facebook.com/123_456");
        const call: any = (fb.mock.calls[0] as any[]);
        expect(call[0]).toContain("/123/feed");
        expect(call[1].body).toContain("link=" + encodeURIComponent(preview.link));
        const li = jest.fn(async () => json({}, true, { "x-restli-id": "urn:li:share:9" }));
        expect(await postToLinkedIn({ platform: "linkedin", authorUrn: "urn:li:person:1", accessToken: "t" }, "Hi", preview, li as any)).toBe("https://www.linkedin.com/feed/update/urn:li:share:9");
        const body = JSON.parse((li.mock.calls[0] as any[])[1].body);
        expect(body.specificContent["com.linkedin.ugc.ShareContent"].media[0].originalUrl).toBe(preview.link);
    });
    it("to Instagram: makes the picture post then publishes it; a post with no picture is refused", async () => {
        const ig = jest.fn().mockResolvedValueOnce(json({ id: "c1" })).mockResolvedValueOnce(json({ id: "p9" }));
        const withPicture = { ...preview, imageUrl: "https://example.com/a.jpg" };
        expect(await postToInstagram({ platform: "instagram", igUserId: "77", accessToken: "t" }, "Hi", withPicture, ig as any)).toContain("p9");
        expect((ig.mock.calls[0] as any[])[0]).toContain("/77/media");
        expect((ig.mock.calls[0] as any[])[1].body).toContain("image_url=");
        expect((ig.mock.calls[1] as any[])[0]).toContain("/77/media_publish");
        await expect(postToInstagram({ platform: "instagram", igUserId: "77", accessToken: "t" }, "Hi", { ...preview, imageUrl: "" }, ig as any)).rejects.toThrow(/picture/);
    });
});

// A tiny in-memory stand-in for the two collections.
function fakeDb(accounts: any[], posts: any[]) {
    const tables: Record<string, any[]> = { socialaccounts: accounts, socialposts: posts };
    return {
        collection: (name: string) => ({
            findOne: async (q: any) => tables[name].find((r) => Object.entries(q).every(([k, v]) => r[k] === v)) ?? null,
            updateOne: async (q: any, u: any) => {
                const r = tables[name].find((x) => x._id === q._id);
                Object.assign(r, u.$set);
            },
            updateMany: async (q: any, u: any) => {
                for (const r of tables[name]) {
                    if (r.status === q.status && r.startedAt < q.startedAt.$lt) Object.assign(r, u.$set);
                }
            },
            findOneAndUpdate: async (q: any, u: any) => {
                const r = tables[name].find((x) => x.status === q.status && x.scheduledAt <= q.scheduledAt.$lte);
                if (!r) return { value: null };
                Object.assign(r, u.$set);
                return { value: r };
            },
        }),
    };
}

describe("scheduled shares", () => {
    const base = { domain: "d", text: "t", title: "T", summary: "S", link: "https://e/x", imageUrl: "" };
    it("go out when their time comes, once, and record how each went", async () => {
        const now = new Date("2026-12-05T10:00:00Z");
        const posts: any[] = [
            { _id: 1, ...base, platform: "facebook", status: "scheduled", scheduledAt: new Date("2026-12-05T09:00:00Z") },
            { _id: 2, ...base, platform: "facebook", status: "scheduled", scheduledAt: new Date("2026-12-06T09:00:00Z") },
            { _id: 3, ...base, platform: "linkedin", status: "scheduled", scheduledAt: new Date("2026-12-05T09:30:00Z") },
        ];
        const accounts = [{ domain: "d", platform: "facebook", config: { pageId: "1", pageToken: "t" } }];
        const fetchFn = jest.fn(async () => json({ id: "1_2" }));
        const done = await runShares(fakeDb(accounts, posts), fetchFn as any, now);
        expect(done.map((d) => [d._id, d.status])).toEqual([[1, "posted"], [3, "failed"]]);
        expect((posts[1] as any).status).toBe("scheduled"); // later one waits
        expect((posts[2] as any).error).toMatch(/not connected/);
        expect(fetchFn).toHaveBeenCalledTimes(1);
        expect(await runShares(fakeDb(accounts, posts), fetchFn as any, now)).toEqual([]); // nothing goes out twice
    });
    it("a share left part way by a stopped program is marked failed, not left posting", async () => {
        const now = new Date("2026-12-05T10:00:00Z");
        const posts: any[] = [
            { _id: 1, ...base, platform: "facebook", status: "posting", startedAt: new Date("2026-12-05T09:00:00Z") },
            { _id: 2, ...base, platform: "facebook", status: "posting", startedAt: new Date("2026-12-05T09:59:00Z") },
        ];
        await runShares(fakeDb([], posts), jest.fn() as any, now);
        expect(posts[0].status).toBe("failed");
        expect(posts[0].error).toMatch(/Stopped part way/);
        expect(posts[1].status).toBe("posting"); // still within its time
    });
    it("every call to another service has a time limit", async () => {
        const now = new Date("2026-12-05T10:00:00Z");
        const posts: any[] = [{ _id: 1, ...base, platform: "facebook", status: "scheduled", scheduledAt: now }];
        const accounts = [{ domain: "d", platform: "facebook", config: { pageId: "1", pageToken: "t" } }];
        const fetchFn = jest.fn(async () => json({ id: "1_2" }));
        await runShares(fakeDb(accounts, posts), fetchFn as any, now);
        expect((fetchFn.mock.calls[0] as any[])[1].signal).toBeInstanceOf(AbortSignal);
    });
    it("a picture address that is not http(s) is never fetched", async () => {
        const fetchFn = jest.fn(async (url: string) =>
            url.endsWith("createSession") ? json({ accessJwt: "jwt", did: "did:x" }) : json({ uri: "at://did:x/app.bsky.feed.post/1" }),
        );
        await postToBluesky({ platform: "bluesky", handle: "h", appPassword: "p" }, "Hi", { ...preview, imageUrl: "file:///etc/passwd" }, fetchFn as any);
        expect(fetchFn.mock.calls.some((c: any[]) => String(c[0]).startsWith("file:"))).toBe(false);
    });
});

describe("who may share", () => {
    it("only people who manage the site's settings post to its accounts", async () => {
        const writer = { subdomain: { _id: "d" }, user: { userId: "w", permissions: ["course:manage"] } } as any;
        await expect(shareBlog("x", ["bluesky"], {}, null, writer)).rejects.toThrow();
        await expect(cancelShare("6b14196dd3d0408faf629d2a", writer)).rejects.toThrow();
        await expect(retryShare("6b14196dd3d0408faf629d2a", writer)).rejects.toThrow();
    });
});

describe("files members may attach", () => {
    it("are fresh uploads only", () => {
        expect(isFreshUpload({ mediaId: "a1", file: "https://files.example.com/b/i/a1/main.jpg?X-Amz=1" }, "a1")).toBe(true);
        expect(isFreshUpload({ mediaId: "a1", file: "https://files.example.com/b-public/p/a1/main.jpg" }, "a1")).toBe(false);
        expect(isFreshUpload({ mediaId: "a1", file: "https://files.example.com/b/i/zz/main.jpg" }, "a1")).toBe(false);
        expect(isFreshUpload(null, "a1")).toBe(false);
    });
});

describe("passwords and tokens in the database", () => {
    const was = process.env.COURSELIT_JWT_SECRET;
    beforeEach(() => {
        process.env.COURSELIT_JWT_SECRET = "one";
    });
    afterAll(() => {
        process.env.COURSELIT_JWT_SECRET = was;
    });

    it("are locked, open again, and differ each time", () => {
        const a = lockSecret("app-pässword", "x");
        expect(isLocked(a)).toBe(true);
        expect(a).not.toContain("app-p");
        expect(a).not.toBe(lockSecret("app-pässword", "x"));
        expect(openSecret(a, "x")).toBe("app-pässword");
        expect(lockSecret(a, "x")).toBe(a); // never twice
        expect(openSecret("saved before", "x")).toBe("saved before");
    });
    it("do not open in another place, with another key, or once changed", () => {
        const a = lockSecret("secret", "x");
        expect(() => openSecret(a, "y")).toThrow(/Type it in again/);
        const b = Buffer.from(a.slice(8), "base64");
        b[b.length - 1] ^= 1;
        expect(() => openSecret(a.slice(0, 8) + b.toString("base64"), "x")).toThrow(/Type it in again/);
        process.env.COURSELIT_JWT_SECRET = "two";
        expect(() => openSecret(a, "x")).toThrow(/Type it in again/);
    });
    it("only the secret parts of an account are locked, and posting uses the real ones", async () => {
        const config = lockConfig("d", "facebook", { pageId: "123", pageToken: "tok" });
        expect(config.pageId).toBe("123");
        expect(isLocked(config.pageToken)).toBe(true);
        expect(openConfig("d", "facebook", config)).toEqual({ pageId: "123", pageToken: "tok" });
        const now = new Date("2026-12-28T10:00:00Z");
        const posts: any[] = [{ _id: 1, domain: "d", title: "T", summary: "S", link: "https://e.com", text: "Hi", platform: "facebook", status: "scheduled", scheduledAt: now }];
        const fetchFn = jest.fn(async () => json({ id: "1_2" }));
        await runShares(fakeDb([{ domain: "d", platform: "facebook", config }], posts), fetchFn as any, now);
        expect(posts[0].status).toBe("posted");
        expect((fetchFn.mock.calls[0] as any[])[1].body).toContain("access_token=tok");
    });
    it("accounts saved before are locked once", async () => {
        const rows: any[] = [{ _id: 1, domain: "d", platform: "bluesky", config: { handle: "h", appPassword: "p" } }];
        const db = {
            collection: () => ({
                find: () => ({ toArray: async () => rows }),
                updateOne: async (_: any, u: any) => {
                    Object.assign(rows[0], u.$set);
                    return { modifiedCount: 1 };
                },
            }),
        };
        expect(await lockOldAccounts(db)).toBe(1);
        expect(openConfig("d", "bluesky", rows[0].config).appPassword).toBe("p");
        expect(isLocked(rows[0].config.appPassword)).toBe(true);
        expect(await lockOldAccounts(db)).toBe(0);
    });
});
