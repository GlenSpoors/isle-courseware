/**
 * @jest-environment node
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createHmac } from "node:crypto";
import { checkedWebhook } from "@/payments-new/helpers";

describe("what people may set on their own account through the sign-in library", () => {
    // Better Auth lets a signed-in person set any extra field of theirs unless it says `input: false`
    // (28 Dec 2026: anyone could make themselves an administrator). Every extra field must say it.
    it("none of the extra fields", () => {
        const code = readFileSync(path.join(__dirname, "../../auth.ts"), "utf8");
        const start = code.indexOf("additionalFields: {");
        const block = code.slice(start, code.indexOf("account: {", start));
        const fields = block.match(/type: "/g)!.length;
        expect(fields).toBeGreaterThanOrEqual(8);
        expect(block.match(/^\s*input: false,/gm)!.length).toBe(fields);
    });
});

describe("webhooks signed by Razorpay and LemonSqueezy", () => {
    const body = JSON.stringify({ event: "order.paid" });
    const sign = (secret: string) => createHmac("sha256", secret).update(body).digest("hex");
    it("are read only with the right signature", () => {
        expect(checkedWebhook(body, sign("s"), "s")).toEqual({ event: "order.paid" });
        expect(() => checkedWebhook(body, sign("other"), "s")).toThrow("Wrong signature");
        expect(() => checkedWebhook(body, "short", "s")).toThrow("Wrong signature");
        expect(() => checkedWebhook(body, null, "s")).toThrow("Missing signature");
        expect(() => checkedWebhook(body, sign(""), undefined)).toThrow("not set");
    });
});
