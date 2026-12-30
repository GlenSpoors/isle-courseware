/**
 * @jest-environment node
 */
import DomainModel from "@models/Domain";
import CourseModel from "@models/Course";
import PaymentPlanModel from "@models/PaymentPlan";
import MembershipModel from "@models/Membership";
import { idsIn, ownedAmong, priceOf, publicPost, publicPosts, publicProducts, summaryOf } from "@/lib/public-info";
import { lockSecret, openSecret } from "@courselit/common-logic";
import { applyFrame, parseFrame } from "@/lib/menu-file";
import { cleanFooterLook, footerLookStyle } from "@courselit/utils";

const words = (text: string) => JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

let domain: any;
const made = (over: any) =>
    (CourseModel as any).create({ domain: domain._id, title: over.courseId, slug: over.courseId, creatorId: "u", type: "course", cost: 0, costType: "free", privacy: "public", published: true, groups: [], pageId: `page-${over.courseId}`, ...over });

beforeAll(async () => {
    domain = await (DomainModel as any).create({ name: "public-info", email: "o@site.example", settings: { currencyISOCode: "aud" } });
    await made({ courseId: "sold" });
    await made({ courseId: "unlisted", privacy: "unlisted" });
    await made({ courseId: "draft", published: false });
    await made({ courseId: "open-post", type: "blog", description: words("Hello there everyone") });
    await made({ courseId: "limited-post", type: "blog", audience: "members", description: words("Only for members") });
    await made({ courseId: "draft-post", type: "blog", published: false, description: words("Not yet") });
    await (PaymentPlanModel as any).create({ domain: domain._id, planId: "p1", name: "P", type: "onetime", oneTimeAmount: 12.5, entityId: "sold", entityType: "course", userId: "u" });
    await (MembershipModel as any).create([
        { domain: domain._id, membershipId: "m1", userId: "u1", entityId: "sold", entityType: "course", status: "active", paymentPlanId: "p1", sessionId: "s1" },
        { domain: domain._id, membershipId: "m2", userId: "u1", entityId: "unlisted", entityType: "course", status: "expired", paymentPlanId: "p1", sessionId: "s2" },
    ]);
});

describe("what anyone may read about the site", () => {
    it("lists products on sale, and an unlisted one only when asked for by its number", async () => {
        expect(await publicProducts(domain, null)).toEqual([{ id: "sold", title: "sold", page: "/p/page-sold", open: "/course/sold/sold", free: false, price: "$12.50" }]);
        expect((await publicProducts(domain, ["unlisted", "draft", "open-post"])).map((p) => p.id)).toEqual(["unlisted"]);
        expect(await publicProducts(domain, [])).toEqual([]);
    });

    it("gives public posts, and never the words of a limited one or a draft", async () => {
        const posts = await publicPosts(domain._id, 10);
        expect(posts.map((p) => p.id).sort()).toEqual(["limited-post", "open-post"]);
        expect(posts.find((p) => p.id === "open-post")!.summary).toBe("Hello there everyone");
        expect(JSON.stringify(posts)).not.toContain("Not yet");
        expect(JSON.stringify(await publicPost(domain._id, "open-post"))).toContain("Hello there everyone");
        expect(await publicPost(domain._id, "draft-post")).toBeNull();
        expect(await publicPost(domain._id, "sold")).toBeNull();
        expect(await publicPosts(domain._id, NaN)).toEqual([]);
        const limited: any = await publicPost(domain._id, "limited-post");
        expect(limited.limited).toBe(true);
    });

    it("knows what someone has now, not what has run out", async () => {
        expect(await ownedAmong(domain._id, "u1", ["sold", "unlisted", "x"])).toEqual(["sold"]);
        expect(await ownedAmong(domain._id, "u2", ["sold"])).toEqual([]);
    });

    it("reads ids, prices and opening words with care", () => {
        expect(idsIn("a,b c,$x,d-1," + "z".repeat(80))).toEqual(["a", "d-1"]);
        expect(idsIn(Array(99).fill("a").join(","))).toHaveLength(24);
        expect(priceOf({}, [])).toEqual({ free: false, price: "" });
        expect(summaryOf("{broken")).toBe("");
        expect(summaryOf(words("one two three"), 8)).toBe("one two…");
    });
});

describe("a site moved here from another version", () => {
    it("still opens the secrets it locked, with that version's name and not without", () => {
        const before = { ...process.env };
        process.env.COURSELIT_JWT_SECRET = "s".repeat(40);
        process.env.DATA_NAME = "older-name";
        const locked = lockSecret("token", "x");
        expect(openSecret(locked, "x")).toBe("token");
        delete process.env.DATA_NAME;
        expect(() => openSecret(locked, "x")).toThrow();
        process.env.DATA_NAME = "Bad Name";
        expect(() => lockSecret("token", "x")).toThrow("DATA_NAME");
        process.env = before;
    });
});

describe("a menu file", () => {
    const shared = { header: { settings: { links: [{ label: "Old", href: "/old" }], keep: 1 } }, footer: { settings: { sections: [{ name: "Legal", links: [{ label: "Terms", href: "/p/terms" }] }, { name: "Away", links: [{ label: "x", href: "https://old.example" }] }] } } };

    it("changes only the chosen parts, keeps the site's own columns, and drops unsafe addresses", () => {
        const frame = parseFrame({ kind: "site-frame", menu: [{ label: "Home", href: "https://w.example", newTab: true }, { label: "Bad", href: "javascript:alert(1)" }], socials: { youtube: "https://y.example", github: "mailto:a@b.co" }, footer: [{ name: "More", links: [{ label: "A", href: "https://w.example/a" }] }] });
        const next = applyFrame(shared, frame, { menu: true, footer: true });
        expect(next.header.settings.links.map((l: any) => l.label)).toEqual(["Home"]);
        expect(next.header.settings.keep).toBe(1);
        expect(next.footer.settings.sections.map((s: any) => s.name)).toEqual(["More", "Legal"]);
        expect(next.footer.settings.socials).toBeUndefined();
        expect(frame.socials).toEqual({ youtube: "https://y.example" });
        expect(shared.header.settings.links[0].label).toBe("Old");
        expect(applyFrame(shared, parseFrame({ kind: "site-frame" }), { menu: true, socials: true, footer: true })).toEqual(shared);
        expect(() => parseFrame({ menu: [] })).toThrow("not a menu file");
    });

    it("brings plain footer lines and the footer's colours, and does not repeat this site's own links", () => {
        const file = { kind: "site-frame", footer: [{ name: "Us", links: [{ label: "Terms", href: "https://site.example/p/terms" }, { label: "ABN: 1" }, { label: "Bad", href: "javascript:alert(1)" }] }], footerLook: { background: "#000", text: "#fff", image: "https://www.example.com/a.jpg", shade: 47 } };
        const frame = parseFrame(file);
        expect(frame.footer[0].links).toEqual([{ label: "Terms", href: "https://site.example/p/terms" }, { label: "ABN: 1", href: "" }]);
        expect(frame.footerLook).toEqual({ background: "#000000", text: "#ffffff", image: "https://www.example.com/a.jpg", shade: 47, shadeColor: "#000000" });
        const shared = { footer: { settings: { sections: [{ name: "Legal", links: [{ label: "Terms", href: "/p/terms" }] }, { name: "More", links: [{ label: "Help", href: "/p/help" }] }] } } };
        const next = applyFrame(shared, frame, { footer: true, look: true }, "site.example");
        expect(next.footer.settings.sections.map((c: any) => c.name)).toEqual(["Us", "More"]);
        expect(next.footer.settings.look.background).toBe("#000000");
        // Brought in again: the same, nothing lost or doubled. And the colours only when asked for.
        expect(applyFrame(next, frame, { footer: true, look: true }, "site.example")).toEqual(next);
        expect(applyFrame(shared, frame, { footer: true }, "site.example").footer.settings.look).toBeUndefined();
    });

    it("never puts anything but a checked look in a footer's style", () => {
        expect(cleanFooterLook({ background: "red;}" })).toBeUndefined();
        expect(cleanFooterLook({ background: "#111111", text: "#222222" })!.text).toBe("#ffffff");
        for (const image of ['https://e.example/a.jpg");}*{', "javascript:alert(1)", "https://e.example/a b", "data:image/png;base64,x"]) expect(cleanFooterLook({ background: "#000000", image })!.image).toBeUndefined();
        expect(footerLookStyle({ background: "#ff0000", text: "#000000" })).toMatchObject({ backgroundColor: "#ff0000", "--background": "0 100% 50%", "--foreground": "0 0% 0%" });
        expect(footerLookStyle(undefined)).toBeUndefined();
    });
});
