/**
 * Every question the pages ask, held against what the server answers: a renamed type or field that a page still uses fails here,
 * not in front of someone. Questions put together from pieces (with ${...}) are only looked at for words that do not exist.
 */
import fs from "node:fs";
import path from "node:path";
import { GraphQLEnumType, parse, validate } from "graphql";
import schema from "@/graphql/index";

const web = path.resolve(__dirname, "../../.."), root = path.resolve(web, "../..");
const files = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        /^(node_modules|dist|\.next|__tests__|__mocks__)$/.test(e.name) ? [] : e.isDirectory() ? files(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : [],
    );
const all = [...["app", "components", "hooks", "lib", "ui-lib"].map((d) => path.join(web, d)), ...fs.readdirSync(path.join(root, "packages")).map((p) => path.join(root, "packages", p, "src")).filter((p) => fs.existsSync(p))].flatMap(files);
const words = new Set(Object.values((schema as any).getTypeMap()).flatMap((t: any) => (t instanceof GraphQLEnumType ? t.getValues().map((v) => v.name) : [])));

describe("The pages and the server speak the same words", () => {
    const wrong: string[] = []; let whole = 0, pieces = 0;
    for (const file of all) {
        const text = fs.readFileSync(file, "utf8");
        for (const [, q] of Array.from(text.matchAll(/`(\s*(?:query|mutation)\b[^`]*)`/g))) {
            const at = path.relative(root, file);
            if (q.includes("${")) {
                pieces++;
                for (const [, value] of Array.from(q.replace(/"[^"]*"/g, '""').matchAll(/:\s*(\[?[A-Z][A-Z_]+(?:\s*,\s*[A-Z][A-Z_]+)*\]?)(?=[\s,)}\]])/g)))
                    for (const w of value.match(/[A-Z_]+/g) ?? []) if (!words.has(w)) wrong.push(`${at}: ${w}`);
                continue;
            }
            whole++;
            try { validate(schema as any, parse(q)).forEach((e) => wrong.push(`${at}: ${e.message}`)); } catch (e: any) { wrong.push(`${at}: ${e.message}`); }
        }
    }
    it("finds the questions", () => { expect(whole).toBeGreaterThan(100); expect(pieces).toBeGreaterThan(10); });
    it("and none asks for something that is not there", () => { expect(wrong).toEqual([]); });
});
