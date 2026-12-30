/**
 * The Stripe secrets in a site's settings, locked with secret-box. Both kinds are read (locked, or as they were saved before), new
 * ones are saved locked, and ones already there are changed only by `payment-keys.mjs` in the queue , on
 * purpose and never at start-up: it can be undone, which an older version of the app needs. No key is ever printed.
 */
import { isLocked, lockSecret, openSecret } from "./secret-box";

export const STRIPE_SECRETS = ["stripeSecret", "stripeWebhookSecret"] as const;
export type StripeSecret = (typeof STRIPE_SECRETS)[number];

const where = (name: StripeSecret) => `payment|${name}`;
const HELP = "The saved Stripe key could not be opened. Type it in again in Settings → Payment.";

export const lockStripeSecret = (name: StripeSecret, value: string) => lockSecret(value, where(name));
export const openStripeSecret = (name: StripeSecret, value?: string) => (value ? openSecret(value, where(name), HELP) : value);

/** `check` changes nothing. A key is replaced only after the new form has been opened again and is the same key. */
export async function changeStripeSecrets(db: any, how: "check" | "lock" | "unlock"): Promise<string[]> {
    const domains = db.collection("domains");
    const report: string[] = [];
    for (const d of await domains.find({}).toArray()) {
        for (const name of STRIPE_SECRETS) {
            const saved = d.settings?.[name];
            const say = (text: string) => report.push(`${d.name} ${name}: ${text}`);
            if (typeof saved !== "string" || !saved) { say("none saved"); continue; }
            const plain = openStripeSecret(name, saved) as string; // throws, before anything is written, if it can't be opened
            const now = isLocked(saved) ? "locked, opens" : "not locked";
            const next = how === "lock" ? lockStripeSecret(name, plain) : plain;
            if (how === "check" || (how === "lock") === isLocked(saved)) { say(now); continue; }
            if (openStripeSecret(name, next) !== plain) throw new Error(`${name}: the check failed; nothing was changed.`);
            const path = `settings.${name}`;
            const r = await domains.updateOne({ _id: d._id, [path]: saved }, { $set: { [path]: next } });
            say(r.modifiedCount === 1 ? (how === "lock" ? "locked now" : "unlocked now") : "changed by someone meanwhile, left alone: run it again");
        }
    }
    return report;
}
