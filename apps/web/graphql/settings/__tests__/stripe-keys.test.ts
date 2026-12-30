import mongoose from "mongoose";
import { createHmac } from "node:crypto";
import { UIConstants } from "@courselit/common-models";
import { changeStripeSecrets, isLocked } from "@courselit/common-logic";
import constants from "@/config/constants";
import DomainModel from "@/models/Domain";
import StripePayment from "../../../payments-new/stripe-payment";
import { getSiteInfo, updatePaymentInfo } from "../logic";

const KEY = "sk_test_madeup1234567890";
const HOOK = "whsec_madeup0987654321";

describe("Stripe keys in the database", () => {
    const old = process.env.COURSELIT_JWT_SECRET;
    let ctx: any;
    const saved = async () => (await mongoose.connection.db!.collection("domains").findOne({ _id: ctx.subdomain._id }))!.settings;
    const run = (how: any) => changeStripeSecrets(mongoose.connection.db, how);

    beforeEach(async () => {
        process.env.COURSELIT_JWT_SECRET = "a-test-secret";
        await DomainModel.deleteMany({ name: "stripe-keys" });
        const subdomain = await DomainModel.create({
            name: "stripe-keys",
            email: "stripe-keys@example.com",
            settings: { title: "T", currencyISOCode: "aud", paymentMethod: UIConstants.PAYMENT_METHOD_STRIPE, stripeKey: "pk_test_x", stripeSecret: KEY, stripeWebhookSecret: HOOK },
        } as any);
        ctx = { user: { userId: "a", permissions: [constants.permissions.manageSettings] }, subdomain };
    });
    afterAll(async () => {
        await DomainModel.deleteMany({ name: "stripe-keys" });
        process.env.COURSELIT_JWT_SECRET = old;
    });

    const works = async () => {
        const stripe = await new StripePayment((await saved()) as any).setup();
        const body = JSON.stringify({ id: "evt_1", object: "event", type: "x" });
        const t = Math.floor(Date.now() / 1000);
        const sign = (k: string) => new Headers({ "stripe-signature": `t=${t},v1=${createHmac("sha256", k).update(`${t}.${body}`).digest("hex")}` });
        expect((await stripe.verifyWebhook(body, sign(HOOK))).id).toBe("evt_1");
        await expect(stripe.verifyWebhook(body, sign("whsec_other"))).rejects.toThrow();
    };

    it("work before locking, locked, and unlocked again, letter for letter", async () => {
        await works();
        await run("check");
        expect((await saved()).stripeSecret).toBe(KEY);
        const said = (await run("lock")).join("\n");
        const s = await saved();
        expect(isLocked(s.stripeSecret) && isLocked(s.stripeWebhookSecret)).toBe(true);
        expect(JSON.stringify(s) + said).not.toMatch(/madeup/);
        await works();
        await run("lock"); // again: nothing more happens
        expect((await saved()).stripeSecret).toBe(s.stripeSecret);
        await run("unlock");
        expect(await saved()).toMatchObject({ stripeSecret: KEY, stripeWebhookSecret: HOOK });
    });

    it("change nothing when the server's secret is not the one that locked them", async () => {
        await run("lock");
        const before = await saved();
        process.env.COURSELIT_JWT_SECRET = "another";
        await expect(run("unlock")).rejects.toThrow(/could not be opened/);
        await expect(run("check")).rejects.toThrow(/could not be opened/);
        expect(await saved()).toEqual(before);
    });

    it("are saved locked from Settings, an empty box wipes nothing, and they never go back to the browser", async () => {
        await updatePaymentInfo({ stripeSecret: ` ${KEY}2 `, stripeWebhookSecret: "" }, ctx);
        const s = await saved();
        expect(isLocked(s.stripeSecret)).toBe(true);
        expect(s.stripeWebhookSecret).toBe(HOOK);
        await run("unlock");
        expect((await saved()).stripeSecret).toBe(`${KEY}2`);
        const sent = JSON.stringify(await getSiteInfo(ctx));
        expect(sent).not.toMatch(/madeup|locked1/);
    });
});
