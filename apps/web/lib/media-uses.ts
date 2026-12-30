import mongoose from "mongoose";

/**
 * Where the site's files are used, and moving every use of one file to another (the Files page, /dashboard/files).
 * A file is "used" when its id appears anywhere in one of the site's records: as a picture or file field
 * ({ mediaId, file, thumbnail }) or inside an address (pictures in text keep `…/<mediaId>/main.jpg`).
 */

/** Never looked at: logs, sign-in data, mail traffic and the like hold no content. */
const SKIP = new Set([
    "accounts", "activities", "apikeys", "emaildeliveries", "emailevents", "emailreplytokens", "inboundemailreceipts",
    "logs", "mailrequeststatuses", "notifications", "queue_logs", "ratelimitevents", "remindersents", "sessions",
    "sharedmedias", "verifications", "ongoingsequences", "socialaccounts",
]);
/** Counted as uses, never changed by Replace: records that were given out or sealed must stay as they were. */
const KEEP = new Set(["accessrecords", "recordseals", "termsacceptances", "copyrecords", "invoices", "orders", "certificates"]);

const NAMES: Record<string, string> = {
    domains: "Site settings", courses: "Product", lessons: "Lesson", pages: "Page", users: "Person",
    communities: "Community", communityposts: "Community post", communitycomments: "Community comment",
    certificatetemplates: "Certificate design", certificates: "Certificate given", emailtemplates: "Email design",
    sequences: "Email", themes: "Theme", userthemes: "Theme", widgets: "Widget", submissions: "Submission",
    studentrecords: "Student record", siteevents: "Event", quickposts: "Quick post", toolfiles: "Tool file",
    invoices: "Invoice", orders: "Order", copyrecords: "Personal copy", accessrecords: "Access record",
    productdiscussioncomments: "Discussion", productdiscussionreplies: "Discussion", paymentplans: "Payment plan",
};

export type Use = { kind: string; name: string; keep: boolean };

function labelOf(c: string, d: any): Use {
    const name = String(d.title || d.name || d.pageId || d.email || d.slug || d.courseId || d.lessonId || d._id).slice(0, 80);
    return { kind: NAMES[c] || c, name, keep: KEEP.has(c) };
}

async function collections(): Promise<string[]> {
    const db = mongoose.connection.db!;
    const list = await db.listCollections({}, { nameOnly: true }).toArray();
    return list.map((x) => x.name).filter((n) => !SKIP.has(n) && !n.startsWith("system."));
}

const scope = (c: string, domainId: mongoose.Types.ObjectId) => (c === "domains" ? { _id: domainId } : { domain: domainId });

/** For each of `ids`, the records that hold it. */
export async function findUses(domainId: mongoose.Types.ObjectId, ids: string[]): Promise<Map<string, Use[]>> {
    const want = new Set(ids);
    const out = new Map<string, Use[]>();
    if (!want.size) return out;
    for (const c of await collections()) {
        const cur = mongoose.connection.db!.collection(c).find(scope(c, domainId));
        for await (const d of cur) {
            const words = JSON.stringify(d).match(/[A-Za-z0-9_-]{8,}/g);
            if (!words) continue;
            const seen = new Set<string>();
            for (const w of words) {
                if (!want.has(w) || seen.has(w)) continue;
                seen.add(w);
                if (!out.has(w)) out.set(w, []);
                out.get(w)!.push(labelOf(c, d));
            }
        }
    }
    return out;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A copy of `v` with every use of `from` pointing at `to`; `changed` says whether anything moved. */
export function swapIn(v: any, from: any, to: any): { value: any; changed: boolean } {
    let changed = false;
    const fileRe = new RegExp(`[^"'\\s()]*/${esc(from.mediaId)}/main\\.[A-Za-z0-9]+`, "g");
    const thumbRe = new RegExp(`[^"'\\s()]*/${esc(from.mediaId)}/thumb\\.webp`, "g");
    const str = (s: string) => {
        let n = s;
        if (from.file && to.file) n = n.split(from.file).join(to.file);
        if (from.thumbnail && to.thumbnail) n = n.split(from.thumbnail).join(to.thumbnail);
        if (to.file) n = n.replace(fileRe, to.file);
        if (to.thumbnail) n = n.replace(thumbRe, to.thumbnail);
        if (n !== s) changed = true;
        return n;
    };
    const walk = (x: any): any => {
        if (typeof x === "string") return str(x);
        if (Array.isArray(x)) return x.map(walk);
        if (x && typeof x === "object") {
            if (x instanceof Date || x instanceof mongoose.Types.ObjectId || Buffer.isBuffer(x) || x._bsontype) return x;
            if (x.mediaId === from.mediaId) {
                changed = true;
                const o: any = { ...x };
                for (const k of ["mediaId", "originalFileName", "mimeType", "size", "access", "file", "thumbnail"]) {
                    if (to[k] !== undefined) o[k] = to[k];
                }
                return o;
            }
            const o: any = {};
            for (const k of Object.keys(x)) o[k] = walk(x[k]);
            return o;
        }
        return x;
    };
    const value = walk(v);
    return { value, changed };
}

/** Moves every use of `from` to `to` in the site's records (not the kept ones). Returns how many records changed. */
export async function moveUses(domainId: mongoose.Types.ObjectId, from: any, to: any): Promise<number> {
    let n = 0;
    for (const c of await collections()) {
        if (KEEP.has(c)) continue;
        const col = mongoose.connection.db!.collection(c);
        for await (const d of col.find(scope(c, domainId))) {
            if (!JSON.stringify(d).includes(from.mediaId)) continue;
            const { value, changed } = swapIn(d, from, to);
            if (!changed) continue;
            await col.replaceOne({ _id: d._id }, value);
            n++;
        }
    }
    return n;
}
