/**
 * @jest-environment node
 */
import { allowedPicture } from "@/lib/image-hosts";
import { queryRefusal } from "@/lib/graph-limits";
import { looksLikeEmail, throttled } from "@/lib/throttle";

describe("Limits on what visitors can ask for", () => {
    it("lets an ordinary request through", () => {
        expect(
            queryRefusal("query { user: getUser { email name } }", false),
        ).toBeNull();
        expect(queryRefusal("{ __typename }", false)).toBeNull();
        expect(queryRefusal("not graphql {", false)).toBeNull();
    });

    it("refuses a request repeated many times over", () => {
        const many = Array.from(
            { length: 500 },
            (_, i) => `a${i}: getSiteInfo { name }`,
        ).join(" ");
        expect(queryRefusal(`{ ${many} }`, false)).toMatch(/too much/);
        expect(queryRefusal(`{ ${many} }`, true)).toMatch(/too much/);
        expect(queryRefusal(" ".repeat(300_000), true)).toMatch(/too much/);
    });

    it("describes the interface only to someone signed in", () => {
        const describe_ = "{ __schema { types { name } } }";
        expect(queryRefusal(describe_, false)).toMatch(/not available/);
        expect(queryRefusal(describe_, true)).toBeNull();
    });

    it("resizes only pictures of this site and the listed hosts", () => {
        const list = "files.example.org, www.example.org";
        const own = "members.example.org";
        expect(allowedPicture("/logo.png", own, list)).toBe(true);
        expect(
            allowedPicture("https://files.example.org/a.webp", own, list),
        ).toBe(true);
        expect(
            allowedPicture("https://members.example.org/a.webp", own, list),
        ).toBe(true);
        expect(
            allowedPicture("https://img.youtube.com/vi/x/1.jpg", own, list),
        ).toBe(true);
        expect(allowedPicture("https://other.test/a.jpg", own, list)).toBe(
            false,
        );
        expect(allowedPicture("//other.test/a.jpg", own, list)).toBe(false);
        expect(allowedPicture("/\\other.test/a.jpg", own, list)).toBe(false);
        expect(
            allowedPicture("https://files.example.org.other.test/a", own, list),
        ).toBe(false);
        expect(allowedPicture("https://other.test/a.jpg", own, "")).toBe(true);
    });

    it("stops a visitor after their turns are used", () => {
        const key = `test-${Math.random()}`;
        expect([1, 2, 3].map(() => throttled(key, 2))).toEqual([
            false,
            false,
            true,
        ]);
    });

    it("knows an email address from other text", () => {
        expect(looksLikeEmail("a@example.com")).toBe(true);
        expect(looksLikeEmail("zzprobe")).toBe(false);
        expect(looksLikeEmail("a@example.com, b@example.com")).toBe(false);
    });
});
