/**
 * @jest-environment node
 */
import DomainModel from "@models/Domain";
import CourseModel from "@models/Course";
import CommunityModel from "@models/Community";
import MembershipModel from "@models/Membership";
import { canReadPost, gatePost } from "@/lib/blog-audience";
import { menuFileAt } from "@/lib/menu-file";
import { publicPost } from "@/lib/public-info";
import { convertFiltersToDBConditions } from "@courselit/common-logic";
import { updateCourse } from "@/graphql/courses/logic";

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const words = JSON.stringify({ type: "doc", content: [p("One"), p("Two"), p("Three"), p("SECRET")] });
let domain: any;
const as = (user: any) => ({ subdomain: domain, user }) as any;
const reader = (userId: string) => as({ userId, permissions: [] });

beforeAll(async () => {
    domain = await (DomainModel as any).create({ name: "post-readers", email: "o@site.example" });
    for (const id of ["poets", "painters"]) await (CommunityModel as any).create({ domain: domain._id, communityId: id, name: id, slug: id, pageId: id, enabled: true, deleted: false });
    const member = (userId: string, entityId: string, status: string) => ({ domain: domain._id, membershipId: `${userId}-${entityId}`, userId, entityId, entityType: "community", status, paymentPlanId: "free", sessionId: `${userId}-${entityId}` });
    await (MembershipModel as any).create([member("poet", "poets", "active"), member("painter", "painters", "active"), member("gone", "poets", "expired"), member("asked", "poets", "pending")]);
    await (CourseModel as any).create({ domain: domain._id, courseId: "verse", title: "verse", slug: "verse", creatorId: "w", type: "blog", cost: 0, costType: "free", privacy: "public", published: true, groups: [], audience: "group", audienceGroups: ["poets"], description: words });
});

describe("a post for chosen groups", () => {
    const post = { type: "blog", audience: "group", audienceGroups: ["poets"], description: words };

    it("is read by people in the group now, and by the writers", async () => {
        expect(await canReadPost(post, reader("poet"))).toBe(true);
        for (const id of ["painter", "gone", "asked", "nobody"]) expect([id, await canReadPost(post, reader(id))]).toEqual([id, false]);
        expect(await canReadPost(post, as(null))).toBe(false);
        expect(await canReadPost(post, as({ userId: "w", permissions: ["course:manage"] }))).toBe(true);
    });

    it("is read by nobody else while no group is chosen", async () => {
        for (const audienceGroups of [[], undefined]) expect(await canReadPost({ ...post, audienceGroups }, reader("poet"))).toBe(false);
    });

    it("never sends its words to anyone else", async () => {
        expect(JSON.stringify(await gatePost(post, reader("painter")))).not.toContain("SECRET");
        expect(JSON.stringify(await gatePost(post, reader("poet")))).toContain("SECRET");
        const open: any = await publicPost(domain._id, "verse");
        expect(open.limited).toBe(true);
        expect(JSON.stringify(open)).not.toContain("SECRET");
    });

    it("keeps only groups of this site", async () => {
        await updateCourse({ id: "verse", audienceGroups: ["painters", "elsewhere"] } as any, as({ userId: "w", name: "W", permissions: ["course:manage", "course:manage_any"] }));
        const saved: any = await (CourseModel as any).findOne({ courseId: "verse" }).lean();
        expect([saved.audience, saved.audienceGroups]).toEqual(["group", ["painters"]]);
    });

    it("is emailed to the people in the groups now", async () => {
        const who = async (value: string) => {
            const found = await convertFiltersToDBConditions({ domain: domain._id, filter: { aggregator: "or", filters: [{ name: "community", condition: "Member of", value }] }, membershipModel: MembershipModel } as any);
            return JSON.stringify(found);
        };
        const poets = await who("poets"), both = await who("poets | painters");
        expect(poets).toContain('"poet"');
        expect(poets).not.toMatch(/painter|gone|asked/);
        expect(both).toMatch(/"poet"/);
        expect(both).toMatch(/"painter"/);
    });
});

it("reads the menu file of a website from the website's own address", () => {
    for (const a of ["https://www.site.example", "https://www.site.example/", "https://www.site.example/?a=1"]) expect(menuFileAt(a)).toBe("https://www.site.example/site-frame.json");
    expect(menuFileAt("https://site.example/files/menu.json")).toBe("https://site.example/files/menu.json");
});
