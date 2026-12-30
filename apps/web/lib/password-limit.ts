import mongoose from "mongoose";
import { assertRateLimit } from "./assert-rate-limit";

const WINDOW = 15 * 60 * 1000;

/**
 * Guessing a password is limited: 10 tries a quarter hour for one address, 30 from one connection. (The sign-in
 * library also slows bursts.) Anything but a password sign-in passes.
 */
export async function tooManyPasswordTries(req: Request): Promise<boolean> {
    if (!/\/sign-in\/+email\/*$/i.test(new URL(req.url).pathname)) return false;
    const domainId = req.headers.get("domainId");
    if (!domainId) return false;
    let email = "";
    try {
        email = String((await req.clone().json())?.email || "")
            .trim()
            .toLowerCase()
            .slice(0, 254);
    } catch {
        // An unreadable request still counts against the connection.
    }
    const ip =
        (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() ||
        "unknown";
    const domain = new mongoose.Types.ObjectId(domainId);
    try {
        for (const [subjectId, limit] of [
            [`ip:${ip}`, 30],
            [`email:${email}`, 10],
        ] as const) {
            await assertRateLimit({
                domain,
                userId: "anonymous",
                scope: "auth",
                action: "password",
                subjectId,
                window: WINDOW,
                limit,
            });
        }
    } catch {
        return true;
    }
    return false;
}
