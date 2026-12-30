/**
 * Locks a secret before it goes in the database (social account passwords and tokens), so someone who gets hold of the
 * database alone cannot read it. AES-256-GCM; the key is made from COURSELIT_JWT_SECRET, which the web app and the background
 * worker both have and which is kept in the server's .env, not in the database. `where` (whose secret it is) is part of the
 * lock: a locked value copied to another place does not open. Changing COURSELIT_JWT_SECRET means typing the secrets in again.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { dataName } from "./data-name";

const MARK = "locked1:";

const keyFor = () => {
    const secret = process.env.COURSELIT_JWT_SECRET;
    if (!secret) throw new Error("COURSELIT_JWT_SECRET is not set, so secrets cannot be saved or read.");
    return Buffer.from(hkdfSync("sha256", secret, `${dataName()}-secret-box`, "v1", 32));
};

export const isLocked = (value: unknown): boolean => typeof value === "string" && value.startsWith(MARK);

export function lockSecret(value: string, where: string): string {
    if (!value || isLocked(value)) return value;
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", keyFor(), iv);
    c.setAAD(Buffer.from(where));
    const body = Buffer.concat([c.update(value, "utf8"), c.final()]);
    return MARK + Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}

/** The secret itself. One saved before locking existed is given back as it is. */
export function openSecret(
    value: string,
    where: string,
    help = "The saved password or token could not be opened. Type it in again in Settings → Share to other places.",
): string {
    if (!isLocked(value)) return value;
    try {
        const b = Buffer.from(value.slice(MARK.length), "base64");
        const d = createDecipheriv("aes-256-gcm", keyFor(), b.subarray(0, 12));
        d.setAAD(Buffer.from(where));
        d.setAuthTag(b.subarray(12, 28));
        return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
    } catch {
        throw new Error(help);
    }
}
