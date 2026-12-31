/**
 * @jest-environment node
 */
import DomainModel from "@models/Domain";
import CourseModel from "@models/Course";
import LessonModel from "@models/Lesson";
import PageModel from "@models/Page";
import UserModel from "@models/User";
import { getProductOwners, updateCourse } from "../logic";

let domain: any;
const people: Record<string, any> = {};
const as = (name: string) => ({ subdomain: domain, user: people[name] }) as any;
const give = (to: string, by: string) => updateCourse({ id: "own-1", creatorId: people[to]?.userId ?? to } as any, as(by));

beforeAll(async () => {
    domain = await (DomainModel as any).create({ name: "product-owner", email: "o@site.example" });
    for (const [name, permissions, active] of [["admin", ["course:manage", "course:manage_any"], true], ["teacher", ["course:manage"], true], ["second", ["course:manage"], true], ["student", ["course:enroll"], true], ["left", ["course:manage"], false]] as any)
        people[name] = await (UserModel as any).create({ domain: domain._id, userId: `own-${name}`, email: `${name}@owner.example`, name, permissions, active, unsubscribeToken: `own-${name}`, purchases: [] });
    const other = await (DomainModel as any).create({ name: "product-owner-2", email: "x@site.example" });
    await (UserModel as any).create({ domain: other._id, userId: "own-stranger", email: "stranger@owner.example", permissions: ["course:manage"], active: true, unsubscribeToken: "own-stranger", purchases: [] });
    await (CourseModel as any).create({ domain: domain._id, courseId: "own-1", title: "own-1", slug: "own-1", creatorId: "own-teacher", type: "course", cost: 0, costType: "free", privacy: "public", published: false, groups: [], pageId: "own-1" });
    await (PageModel as any).create({ domain: domain._id, pageId: "own-1", type: "product", entityId: "own-1", creatorId: "own-teacher", name: "own-1" });
    for (const by of ["teacher", "admin"]) await (LessonModel as any).create({ domain: domain._id, lessonId: `own-l-${by}`, courseId: "own-1", groupId: "g", title: "L", type: "text", creatorId: `own-${by}`, content: {} });
});

const owner = async () => ((await (CourseModel as any).findOne({ courseId: "own-1" }).lean()) as any).creatorId;

describe("who a product belongs to", () => {
    it("can be given only to people who manage products here, by people who manage them all", async () => {
        for (const to of ["student", "left", "own-stranger", "nobody"]) await expect(give(to, "admin")).rejects.toThrow("can manage products");
        await expect(give("second", "teacher")).rejects.toThrow();
        await expect(getProductOwners(as("teacher"))).rejects.toThrow();
        expect((await getProductOwners(as("admin"))).map((u: any) => u.name)).toEqual(["admin", "second", "teacher"]);
        expect(await owner()).toBe("own-teacher");
    });

    it("takes the page and the owner's own lessons along, and ends the old owner's rights", async () => {
        await give("second", "admin");
        expect(await owner()).toBe("own-second");
        expect(((await (PageModel as any).findOne({ entityId: "own-1" }).lean()) as any).creatorId).toBe("own-second");
        const lessons = await (LessonModel as any).find({ courseId: "own-1" }).sort({ lessonId: 1 }).lean();
        expect(lessons.map((l: any) => l.creatorId)).toEqual(["own-admin", "own-second"]);
        await expect(updateCourse({ id: "own-1", brand: "X" } as any, as("teacher"))).rejects.toThrow();
        await updateCourse({ id: "own-1", brand: "X" } as any, as("second"));
        expect(await owner()).toBe("own-second");
    });
});
