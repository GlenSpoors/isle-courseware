import { ownPath } from "../own-path";

describe("where someone may be sent on to", () => {
    it("takes places on this site", () => {
        for (const p of ["/", "/dashboard", "/course/a-b/x1?tab=2&y=%20#part", "/elsewhere/admin"]) expect(ownPath(p)).toBe(p);
        expect(ownPath(["/dashboard", "/x"])).toBe("/dashboard");
    });
    it("takes nothing else", () => {
        for (const p of [
            "https://evil.example", "//evil.example", "/\\evil.example", "\\\\evil.example", "/\t/evil.example", "/\n/evil.example", " /x", "/a b",
            "javascript:alert(1)", "JaVaScript:alert(1)", "java\nscript:alert(1)", "data:text/html,x", "dashboard", "", "/" + "a".repeat(3000),
            null, undefined, 5, {}, [],
        ]) expect(ownPath(p)).toBe("");
        // and as a browser would read what is taken
        for (const p of ["/x//evil.example", "/@evil.example", "/.//evil.example"]) expect(new URL(ownPath(p) || "/", "https://here.example").origin).toBe("https://here.example");
    });
});
