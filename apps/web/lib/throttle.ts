/**
 * A small limit on how often something may be asked for, kept in memory (one web program serves the site): for the
 * things a visitor can ask for without signing in, which send email, make accounts or take real work to answer.
 */
const hits = new Map<string, number[]>();
export const HOUR = 3600e3;

/** True when `key` has already had `max` turns within the last `windowMs`; otherwise counts this one. */
export function throttled(key: string, max: number, windowMs = HOUR) {
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (hits.size > 5000) hits.clear();
    if (recent.length >= max) {
        hits.set(key, recent);
        return true;
    }
    hits.set(key, [...recent, now]);
    return false;
}

/** The visitor's address as the web server in front reports it (it replaces whatever the visitor claims). */
export const visitorAddress = (headers: Headers) =>
    (headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";

export const looksLikeEmail = (email: string) =>
    email.length <= 200 && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/.test(email);
