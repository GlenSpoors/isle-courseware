/**
 * @jest-environment node
 */
import http from "node:http";
import mongoose from "mongoose";
import { UIConstants } from "@courselit/common-models";
import { auth } from "@/auth";
import DomainModel from "@models/Domain";
import UserModel from "@models/User";
import ConnectionModel from "@/models/Connection";
import SiteEventModel from "@/models/SiteEvent";
import { cleanConnections, linksFor, outsideEvents, saveConnections } from "@/lib/connections";
import { readIcs } from "@/lib/ics-read";
import { myEvents } from "@/lib/my-events";
import { isInside, readOutside } from "@/lib/outside-fetch";
import { forgetPerson } from "@/lib/forget-person";

jest.mock("@/auth", () => ({ auth: { api: { getSession: jest.fn() } } }));
jest.mock("@/app/actions", () => ({ getBackendAddress: async () => "https://site.example" }));
jest.mock("@/services/logger", () => ({ error: jest.fn(), info: jest.fn() }));
jest.mock("@/services/medialit", () => ({ deleteMedia: jest.fn() }));

const from = new Date("2027-01-01T00:00:00Z");
const to = new Date("2027-12-31T00:00:00Z");
const ics = (...events: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events.map((e) => `BEGIN:VEVENT\n${e}\nEND:VEVENT`), "END:VCALENDAR"].join("\n").replace(/\n/g, "\r\n");
const starts = (text: string) => readIcs(text, "k", from, to).map((e) => e.start.toISOString().slice(0, 16));

let domain: any;
let server: http.Server;
let base = "";
let answer = (_req: http.IncomingMessage, res: http.ServerResponse) => void res.end("");

beforeAll(async () => {
    domain = await (DomainModel as any).create({ name: "connections", email: "owner@site.example" });
    server = http.createServer((req, res) => answer(req, res));
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    base = `http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(async () => {
    await new Promise((ok) => server.close(ok));
});
beforeEach(() => {
    delete process.env.OUTSIDE_FETCH_PRIVATE;
    delete process.env.OUTSIDE_HOSTS;
});

describe("reading a calendar", () => {
    it("reads times in UTC, in a zone, without one, whole days, and lengths", () => {
        const [a, b, c, d] = readIcs(
            ics(
                "UID:a\nSUMMARY:One\\, two\nDTSTART:20270301T100000Z\nDTEND:20270301T113000Z\nLOCATION:Hall\nURL:https://e.example/a",
                "UID:b\nSUMMARY:B\nDTSTART;TZID=America/New_York:20270302T100000\nDURATION:PT45M",
                "UID:c\nSUMMARY:C\nDTSTART;VALUE=DATE:20270303",
                "UID:d\nSUMMARY:Long ti\n tle\nDTSTART:20270304T100000\nURL:javascript:alert(1)",
            ),
            "k",
            from,
            to,
        );
        expect(a).toMatchObject({ title: "One, two", where: "Hall", url: "https://e.example/a", end: new Date("2027-03-01T11:30:00Z") });
        expect(b.start).toEqual(new Date("2027-03-02T15:00:00Z"));
        expect(b.end).toEqual(new Date("2027-03-02T15:45:00Z"));
        expect(c.end.getTime() - c.start.getTime()).toBe(86400e3);
        expect(d).toMatchObject({ title: "Long title", url: "", start: new Date("2027-03-04T10:00:00Z") });
    });

    it("repeats weekly on chosen days, keeps the clock time over a clock change, and leaves out the days left out", () => {
        const text = ics("UID:r\nSUMMARY:R\nDTSTART;TZID=America/New_York:20270309T180000\nRRULE:FREQ=WEEKLY;BYDAY=TU,TH;COUNT=4\nEXDATE;TZID=America/New_York:20270311T180000");
        expect(starts(text)).toEqual(["2027-03-09T23:00", "2027-03-16T22:00", "2027-03-18T22:00"]);
    });

    it("counts repeats from long ago, and skips a month that has no such day", () => {
        expect(starts(ics("UID:o\nSUMMARY:O\nDTSTART:20200101T000000Z\nRRULE:FREQ=YEARLY;COUNT=8"))).toEqual(["2027-01-01T00:00"]);
        expect(starts(ics("UID:m\nSUMMARY:M\nDTSTART:20270131T090000Z\nRRULE:FREQ=MONTHLY;UNTIL=20270601T000000Z"))).toEqual(["2027-01-31T09:00", "2027-03-31T09:00", "2027-05-31T09:00"]);
    });

    it("puts a changed date in place of the repeat it changes, and leaves out cancelled events", () => {
        const text = ics(
            "UID:x\nSUMMARY:X\nDTSTART:20270501T100000Z\nRRULE:FREQ=DAILY;COUNT=3",
            "UID:x\nSUMMARY:X later\nRECURRENCE-ID:20270502T100000Z\nDTSTART:20270502T150000Z",
            "UID:y\nSUMMARY:Y\nSTATUS:CANCELLED\nDTSTART:20270501T100000Z",
        );
        expect(starts(text)).toEqual(["2027-05-01T10:00", "2027-05-02T15:00", "2027-05-03T10:00"]);
    });

    it("shows a repeat it does not understand once, survives nonsense, and refuses what is no calendar", () => {
        expect(starts(ics("UID:z\nSUMMARY:Z\nDTSTART:20270501T100000Z\nRRULE:FREQ=MONTHLY;BYDAY=2MO"))).toEqual(["2027-05-01T10:00"]);
        expect(starts(ics("UID:n\nSUMMARY:N\nDTSTART;TZID=Nowhere/Land:20270501T100000", "SUMMARY:No date", "DTSTART:rubbish\nSUMMARY:Q"))).toHaveLength(1);
        expect(() => readIcs("<html>", "k", from, to)).toThrow("not a calendar");
    });

    it("counts repeats from long ago without walking through them", () => {
        const [y, m, d] = from.toISOString().slice(0, 10).split("-");
        const old = (rule: string) => starts(ics(`UID:o\nSUMMARY:O\nDTSTART:19000101T100000Z\nRRULE:${rule}`));
        expect(old("FREQ=DAILY")[0]).toBe(`${y}-${m}-${d}T10:00`);
        expect(old("FREQ=DAILY;COUNT=100")).toEqual([]);
        // 1 January 1900 was a Monday.
        for (const s of old("FREQ=WEEKLY;INTERVAL=2")) {
            expect(new Date(s + "Z").getUTCDay()).toBe(1);
            expect((Date.parse(s.slice(0, 10)) - Date.UTC(1900, 0, 1)) % (14 * 86400e3)).toBe(0);
        }
        expect(old("FREQ=WEEKLY;INTERVAL=2").length).toBeGreaterThan(1);
    });

    it.each(["FREQ=DAILY", "FREQ=WEEKLY;INTERVAL=999;BYDAY=MO", "FREQ=MONTHLY"])("stays quick on a file made to be slow: %s", (rule) => {
        const heavy = ics(...Array.from({ length: 1500 }, (_, i) => `UID:h${i}\nSUMMARY:H\nDTSTART;TZID=Europe/Paris:19000131T000000\nRRULE:${rule}`));
        const at = Date.now();
        readIcs(heavy, "k", from, to);
        expect(Date.now() - at).toBeLessThan(4000);
    });
});

describe("reading from an address someone typed", () => {
    it("knows which addresses are inside", () => {
        for (const a of ["127.0.0.1", "10.1.2.3", "172.18.0.2", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::ffff:127.0.0.1", "fe80::1", "fd00::1", "2002:7f00:1::", "nonsense"]) expect([a, isInside(a)]).toEqual([a, true]);
        for (const a of ["1.1.1.1", "8.8.8.8", "2606:4700:4700::1111"]) expect([a, isInside(a)]).toEqual([a, false]);
    });

    it("refuses this server's own network, by number or by name, other kinds of address and passwords", async () => {
        const asked = jest.fn();
        answer = (_q, res) => { asked(); res.end("secret"); };
        const port = base.split(":")[2];
        for (const a of [base, `http://localhost:${port}`, `http://[::1]:${port}`, `http://2130706433:${port}`, "file:///etc/passwd", "ftp://example.com/", "https://me:pass@example.com/"]) {
            await expect(readOutside(a, 100)).rejects.toThrow();
        }
        expect(asked).not.toHaveBeenCalled();
    });

    it("reads only https, on its usual port", async () => {
        await expect(readOutside("http://example.com/a.ics", 100)).rejects.toThrow("https://");
        await expect(readOutside("https://example.com:8443/a.ics", 100)).rejects.toThrow("port");
    });

    it("reads only the sites the server's settings name, at a redirect too, or none", async () => {
        process.env.OUTSIDE_FETCH_PRIVATE = "on";
        const asked = jest.fn();
        answer = (q, res) => { asked(q.headers.host); return void (q.url === "/away" ? res.writeHead(302, { Location: `http://localhost:${base.split(":")[2]}/x` }).end() : res.end("fine")); };
        process.env.OUTSIDE_HOSTS = "www.example.com, 127.0.0.1, *.example.org";
        expect(await readOutside(`${base}/ok`, 100)).toBe("fine");
        await expect(readOutside(`${base}/away`, 100)).rejects.toThrow("may not read that site");
        expect(asked).toHaveBeenCalledTimes(2);
        for (const a of ["https://evil.example/", "https://www.example.com.evil.example/", "https://example.org.evil.example/", "https://notexample.org/"]) await expect(readOutside(a, 100)).rejects.toThrow("may not read that site");
        for (const a of ["https://example.com:1/", "https://WWW.example.com.:1/", "https://a.example.org:1/"]) await expect(readOutside(a, 100, 300)).rejects.not.toThrow("may not read that site");
        process.env.OUTSIDE_HOSTS = "none";
        await expect(readOutside(`${base}/ok`, 100)).rejects.toThrow("switched off");
        expect(asked).toHaveBeenCalledTimes(2);
    });

    it("follows a few redirects, and stops at a loop, a big file, a slow answer or a refusal", async () => {
        process.env.OUTSIDE_FETCH_PRIVATE = "on";
        answer = (q, res) => {
            if (q.url === "/ok") return void res.end("fine");
            if (q.url === "/to") return void res.writeHead(302, { Location: "/ok" }).end();
            if (q.url === "/loop") return void res.writeHead(302, { Location: "/loop" }).end();
            if (q.url === "/file") return void res.writeHead(302, { Location: "file:///etc/passwd" }).end();
            if (q.url === "/big") return void res.end("x".repeat(5000));
            if (q.url === "/slow") return;
            res.writeHead(403).end();
        };
        expect(await readOutside(`${base}/to`, 100)).toBe("fine");
        await expect(readOutside(`${base}/loop`, 100)).rejects.toThrow("too many");
        await expect(readOutside(`${base}/file`, 100)).rejects.toThrow("public internet");
        await expect(readOutside(`${base}/big`, 1000)).rejects.toThrow("too big");
        await expect(readOutside(`${base}/slow`, 100, 200)).rejects.toThrow("too long");
        await expect(readOutside(`${base}/no`, 100)).rejects.toThrow("403");
    });
});

describe("the Connections page", () => {
    it("keeps only safe addresses, and says what is wrong", () => {
        expect(cleanConnections({ calendars: [{ name: "Shows", url: "webcal://e.example/a.ics" }, { name: "", url: "" }], links: [{ label: "Hub", url: "/p/hub", who: "everyone" }] })).toEqual({
            calendars: [{ name: "Shows", url: "https://e.example/a.ics" }],
            links: [{ label: "Hub", url: "/p/hub", who: "signedin", people: [] }],
        });
        expect(() => cleanConnections({ calendars: [{ name: "x", url: "file:///a" }] })).toThrow("must start with https");
        expect(() => cleanConnections({ calendars: [{ name: "x", url: "http://e.example/a.ics" }] })).toThrow("must start with https");
        for (const url of ["javascript:alert(1)", "//evil.example", "mailto:a@b.co", "data:text/html,x"]) expect(() => cleanConnections({ links: [{ label: "x", url }] })).toThrow("must start with");
        expect(() => cleanConnections({ links: [{ label: "x", url: "https://a.example", who: "people", people: "nobody" }] })).toThrow("Say who sees");
    });

    it("gives each person only their links, and never the addresses on them", async () => {
        await saveConnections(domain._id, {
            links: [
                { label: "All", url: "/a" },
                { label: "Staff", url: "/b", who: "managers" },
                { label: "Two", url: "https://c.example", who: "people", people: "Jo@Site.example, al@site.example" },
            ],
        });
        const seen = async (email: string, permissions: string[] = []) => (await linksFor(domain._id, { email, permissions })).map((l) => l.label);
        expect(await seen("x@site.example")).toEqual(["All"]);
        expect(await seen("x@site.example", [UIConstants.permissions.manageSite])).toEqual(["All", "Staff"]);
        expect(await seen("JO@site.example")).toEqual(["All", "Two"]);
        expect(JSON.stringify(await linksFor(domain._id, { email: "jo@site.example" }))).not.toContain("al@site");
    });

    it("forgets the address of someone whose account is deleted", async () => {
        await forgetPerson({ _id: new mongoose.Types.ObjectId(), userId: "gone", email: "Jo@site.example" }, domain._id, "owner");
        const c: any = await ConnectionModel.findOne({ domain: domain._id }).lean();
        expect(c.links[2].people).toEqual(["al@site.example"]);
        expect(c.links).toHaveLength(3);
    });

    it("puts an outside calendar in My calendar with its name, and goes on when it cannot be read", async () => {
        process.env.OUTSIDE_FETCH_PRIVATE = "on";
        const soon = new Date(Date.now() + 5 * 86400e3).toISOString().slice(0, 10).replace(/-/g, "");
        let asked = 0;
        answer = (q, res) => { asked++; expect(q.headers.cookie).toBeUndefined(); return void (q.url === "/good" ? res.end(ics(`UID:s\nSUMMARY:Show\nDTSTART:${soon}T100000Z`)) : res.writeHead(500).end()); };
        await saveConnections(domain._id, { calendars: [{ name: "Shows", url: `${base}/good` }, { name: "Broken", url: `${base}/bad` }] });
        await (SiteEventModel as any).create({ domain: domain._id, eventId: "own1", title: "Ours", start: "2027-03-01T10:00", tz: "UTC", status: "published", visibility: "public" });
        const events = await myEvents(domain._id, { userId: "u1" }, "This site");
        expect(events.map((e) => [e.title, e.courseTitle]).sort()).toEqual([["Ours", "This site"], ["Show", "Shows"]]);
        expect(events.find((e) => e.title === "Ours")!.uid).toBe("isle-own1");
        await outsideEvents(domain._id);
        expect(asked).toBe(2);
    });
});

describe("the Connections and me routes", () => {
    const request = (method: string, body?: unknown, headers: Record<string, string> = {}, path = "/api/connections") =>
        Object.assign(new Request(`https://site.example${path}`, { method, body: body ? JSON.stringify(body) : undefined, headers: { domain: "connections", "Content-Type": "application/json", ...headers } }), { nextUrl: new URL(`https://site.example${path}`) }) as any;
    const signIn = async (email: string | null, permissions: string[] = [], active = true) => {
        (auth.api.getSession as unknown as jest.Mock).mockResolvedValue(email ? { user: { email } } : null);
        if (email) await (UserModel as any).updateOne({ domain: domain._id, email }, { $set: { userId: email, name: "N", permissions, active, unsubscribeToken: email } }, { upsert: true });
    };

    it("are only for people who manage the site, from this site's own pages", async () => {
        const { GET, POST } = await import("../route");
        await signIn(null);
        expect((await GET(request("GET"))).status).toBe(403);
        await signIn("member@site.example", [UIConstants.permissions.manageUsers]);
        expect((await GET(request("GET"))).status).toBe(403);
        expect((await POST(request("POST", { action: "save" }))).status).toBe(403);
        await signIn("boss@site.example", [UIConstants.permissions.manageSite]);
        expect((await POST(request("POST", { action: "save", links: [] }, { origin: "https://evil.example" }))).status).toBe(403);
        expect((await POST(request("POST", { action: "save" }, { "Content-Type": "text/plain" }))).status).toBe(403);
        const saved = await POST(request("POST", { action: "save", links: [{ label: "A", url: "/a" }] }, { origin: "https://site.example" }));
        expect([saved.status, (await saved.json()).links.length]).toEqual([200, 1]);
        const tried = await POST(request("POST", { action: "try", url: base }));
        expect([tried.status, (await tried.json()).message]).toEqual([400, "That address is not on the public internet."]);
    });

    it("say who is signed in, asking the database afresh, and never to another website", async () => {
        const { GET } = await import("../../me/route");
        await signIn("member@site.example", ["x"]);
        const r = await GET(request("GET"));
        expect(await r.json()).toEqual({ signedIn: true, id: "member@site.example", name: "N", email: "member@site.example", permissions: ["x"], owner: false });
        expect(r.headers.get("access-control-allow-origin")).toBeNull();
        expect(r.headers.get("cache-control")).toContain("no-store");
        expect(auth.api.getSession).toHaveBeenLastCalledWith(expect.objectContaining({ query: { disableCookieCache: true } }));
        await signIn("member@site.example", [], false);
        expect(await (await GET(request("GET"))).json()).toEqual({ signedIn: false });
        // The owner is the account the site belongs to, whatever its permissions; nobody else, whatever theirs.
        await signIn("Owner@Site.example", []);
        expect((await (await GET(request("GET"))).json()).owner).toBe(true);
        await signIn("boss@site.example", [UIConstants.permissions.manageSite, UIConstants.permissions.manageUsers]);
        expect((await (await GET(request("GET"))).json()).owner).toBe(false);
        await signIn(null);
        const products = await import("../../me/products/route");
        expect((await products.GET(request("GET", undefined, {}, "/api/me/products?ids=a"))).status).toBe(401);
        expect((await GET(request("GET", undefined, { domain: "none" }))).status).toBe(404);
    });
});
