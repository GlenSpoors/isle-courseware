/**
 * Sharing a blog post's preview (title, a short summary, a picture and the link back) to other places: Bluesky,
 * Facebook Pages and LinkedIn can be posted to from here with the account details the owner saved; Substack and the
 * rest have no posting service, so the dashboard only offers ready text to copy.
 *
 * A share is a record in `socialposts` ({status: scheduled | posted | failed | cancelled}). The web app posts "now"
 * shares at once, the background worker posts the scheduled ones when they are due; both call `runShares`.
 * Works on the raw collections (`db` is a MongoDB database) and takes `fetch` as a parameter so tests need no network.
 */

import { lockSecret, openSecret } from "./secret-box";

export const SOCIAL_POSTS = "socialposts";
export const SOCIAL_ACCOUNTS = "socialaccounts";

/** Places that can be posted to by Isle Courseware. `fields` are what the owner must save for each. */
export const AUTO_PLATFORMS = {
    bluesky: {
        label: "Bluesky",
        max: 300,
        fields: [
            ["handle", "Handle, e.g. you.bsky.social"],
            ["appPassword", "App password (Bluesky → Settings → Privacy and security → App passwords)"],
        ],
        secret: ["appPassword"],
    },
    facebook: {
        label: "Facebook Page",
        max: 5000,
        fields: [
            ["pageId", "Page ID"],
            ["pageToken", "Page access token (long-lived, with pages_manage_posts)"],
        ],
        secret: ["pageToken"],
    },
    linkedin: {
        label: "LinkedIn",
        max: 3000,
        fields: [
            ["authorUrn", "Author, e.g. urn:li:person:abc123 or urn:li:organization:123"],
            ["accessToken", "Access token (with w_member_social or w_organization_social)"],
        ],
        secret: ["accessToken"],
    },
    instagram: {
        label: "Instagram (photos)",
        max: 2200,
        fields: [
            ["igUserId", "Instagram professional account ID (linked to a Facebook Page)"],
            ["accessToken", "Access token (long-lived, with instagram_content_publish)"],
        ],
        secret: ["accessToken"],
    },
} as const;
export type AutoPlatform = keyof typeof AUTO_PLATFORMS;

/** Places with no posting service: the dashboard offers the text to copy and a link to open. */
export const MANUAL_PLATFORMS = {
    substack: { label: "Substack", open: "https://substack.com/home" },
    threads: { label: "Threads", open: "https://www.threads.net/" },
    mastodon: { label: "Mastodon", open: "" },
} as const;

export interface SharePreview {
    title: string;
    summary: string;
    link: string;
    imageUrl?: string;
}

/** The words that go with the link. Short places get the title, a shortened summary and the link, within their limit. */
export function shareText(
    preview: SharePreview,
    platform: string,
): string {
    const max = (AUTO_PLATFORMS as any)[platform]?.max ?? 500;
    const title = preview.title.trim();
    const tail = platform === "bluesky" ? "" : `\n\n${preview.link}`;
    const summary = preview.summary.replace(/\s+/g, " ").trim();
    const room = max - title.length - tail.length - 4;
    let body = "";
    if (summary && room > 20) {
        body =
            summary.length <= room
                ? summary
                : summary.slice(0, room - 1).replace(/\s+\S*$/, "") + "…";
        body = `\n\n${body}`;
    }
    return `${title}${body}${tail}`.slice(0, max);
}

export interface Account {
    platform: AutoPlatform;
    [key: string]: any;
}

type Fetch = (url: string, init?: any) => Promise<any>;

/** How long one call to another service may take before it is given up. */
export const CALL_TIMEOUT_MS = 20_000;
/** A share still "posting" after this long was interrupted (the program stopped part way). */
export const STUCK_AFTER_MS = 10 * 60_000;

const timed = (fetchFn: Fetch): Fetch => (url, init = {}) =>
    fetchFn(url, { ...init, signal: init.signal ?? AbortSignal.timeout(CALL_TIMEOUT_MS) });

const failure = async (what: string, res: any) => {
    let detail = "";
    try {
        detail = (await res.text()).slice(0, 300);
    } catch {
        /* no body */
    }
    return new Error(`${what}: ${res.status} ${detail}`.trim());
};

/** Link addresses in the words need to be marked so Bluesky makes them clickable (positions are in UTF-8 bytes). */
function blueskyFacets(text: string) {
    const enc = new TextEncoder();
    const facets: any[] = [];
    const re = /https?:\/\/[^\s]+/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
        const start = enc.encode(text.slice(0, m.index)).length;
        facets.push({
            index: { byteStart: start, byteEnd: start + enc.encode(m[0]).length },
            features: [{ $type: "app.bsky.richtext.facet#link", uri: m[0] }],
        });
    }
    return facets;
}

export async function postToBluesky(
    account: Account,
    text: string,
    preview: SharePreview,
    fetchFn: Fetch,
    now: Date = new Date(),
): Promise<string> {
    const host = account.host || "https://bsky.social";
    const session = await fetchFn(`${host}/xrpc/com.atproto.server.createSession`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ identifier: account.handle, password: account.appPassword }),
    });
    if (!session.ok) throw await failure("Bluesky sign-in", session);
    const { accessJwt, did } = await session.json();
    const auth = { authorization: `Bearer ${accessJwt}` };
    const external: any = { uri: preview.link, title: preview.title, description: preview.summary.slice(0, 300) };
    // The picture address was checked when the share was made (it must be one of the site's own files); it is still
    // fetched only over http(s).
    if (preview.imageUrl && /^https?:\/\//i.test(preview.imageUrl)) {
        try {
            const img = await fetchFn(preview.imageUrl);
            if (img.ok) {
                const type = (img.headers?.get?.("content-type") || "image/jpeg").split(";")[0];
                const bytes = Buffer.from(await img.arrayBuffer());
                if (bytes.length < 950_000) {
                    const up = await fetchFn(`${host}/xrpc/com.atproto.repo.uploadBlob`, {
                        method: "POST",
                        headers: { ...auth, "content-type": type },
                        body: bytes,
                    });
                    if (up.ok) external.thumb = (await up.json()).blob;
                }
            }
        } catch {
            /* the post goes without a picture */
        }
    }
    const record = {
        $type: "app.bsky.feed.post",
        text,
        createdAt: now.toISOString(),
        facets: blueskyFacets(text),
        embed: { $type: "app.bsky.embed.external", external },
    };
    const res = await fetchFn(`${host}/xrpc/com.atproto.repo.createRecord`, {
        method: "POST",
        headers: { ...auth, "content-type": "application/json" },
        body: JSON.stringify({ repo: did, collection: "app.bsky.feed.post", record }),
    });
    if (!res.ok) throw await failure("Bluesky post", res);
    const { uri } = await res.json();
    return `https://bsky.app/profile/${did}/post/${String(uri).split("/").pop()}`;
}

export async function postToFacebook(
    account: Account,
    text: string,
    preview: SharePreview,
    fetchFn: Fetch,
): Promise<string> {
    const body = new URLSearchParams({ message: text, link: preview.link, access_token: account.pageToken });
    const res = await fetchFn(`https://graph.facebook.com/v19.0/${encodeURIComponent(account.pageId)}/feed`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: body.toString(),
    });
    if (!res.ok) throw await failure("Facebook post", res);
    const { id } = await res.json();
    return `https://www.facebook.com/${id}`;
}

export async function postToLinkedIn(
    account: Account,
    text: string,
    preview: SharePreview,
    fetchFn: Fetch,
): Promise<string> {
    const res = await fetchFn("https://api.linkedin.com/v2/ugcPosts", {
        method: "POST",
        headers: {
            authorization: `Bearer ${account.accessToken}`,
            "content-type": "application/json",
            "x-restli-protocol-version": "2.0.0",
        },
        body: JSON.stringify({
            author: account.authorUrn,
            lifecycleState: "PUBLISHED",
            specificContent: {
                "com.linkedin.ugc.ShareContent": {
                    shareCommentary: { text },
                    shareMediaCategory: "ARTICLE",
                    media: [
                        {
                            status: "READY",
                            originalUrl: preview.link,
                            title: { text: preview.title },
                            description: { text: preview.summary.slice(0, 250) },
                        },
                    ],
                },
            },
            visibility: { "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC" },
        }),
    });
    if (!res.ok) throw await failure("LinkedIn post", res);
    const id = res.headers?.get?.("x-restli-id") || (await res.json().catch(() => ({}))).id || "";
    return id ? `https://www.linkedin.com/feed/update/${id}` : "https://www.linkedin.com/feed/";
}

/** Instagram only posts pictures: the post's picture with the words as its caption (the link goes in the words, it is not clickable there). */
export async function postToInstagram(
    account: Account,
    text: string,
    preview: SharePreview,
    fetchFn: Fetch,
): Promise<string> {
    if (!preview.imageUrl || !/^https:\/\//i.test(preview.imageUrl))
        throw new Error("Instagram needs a picture (a public https address): add a featured image to the post first.");
    const base = `https://graph.facebook.com/v19.0/${encodeURIComponent(account.igUserId)}`;
    const form = (o: Record<string, string>) => ({
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ ...o, access_token: account.accessToken }).toString(),
    });
    const made = await fetchFn(`${base}/media`, form({ image_url: preview.imageUrl, caption: text }));
    if (!made.ok) throw await failure("Instagram picture", made);
    const { id: creation } = await made.json();
    const res = await fetchFn(`${base}/media_publish`, form({ creation_id: creation }));
    if (!res.ok) throw await failure("Instagram post", res);
    const { id } = await res.json();
    return `https://www.instagram.com/?post=${id}`;
}

const SENDERS: Record<AutoPlatform, typeof postToBluesky | typeof postToFacebook | typeof postToLinkedIn | typeof postToInstagram> = {
    bluesky: postToBluesky,
    facebook: postToFacebook,
    linkedin: postToLinkedIn,
    instagram: postToInstagram,
};

/** An account's details with its secrets locked, as they are kept in the database, and opened again for posting. */
const eachSecret = (domain: any, platform: AutoPlatform, config: any, how: (value: string, where: string) => string) => {
    const out = { ...config };
    for (const key of AUTO_PLATFORMS[platform].secret as readonly string[]) {
        if (typeof out[key] === "string") out[key] = how(out[key], `social|${String(domain)}|${platform}|${key}`);
    }
    return out;
};
export const lockConfig = (domain: any, platform: AutoPlatform, config: any) => eachSecret(domain, platform, config, lockSecret);
export const openConfig = (domain: any, platform: AutoPlatform, config: any) => eachSecret(domain, platform, config, openSecret);

/** Locks any account saved before secrets were locked. Run when the background worker starts; does nothing after that. */
export async function lockOldAccounts(db: any): Promise<number> {
    let changed = 0;
    for (const a of await db.collection(SOCIAL_ACCOUNTS).find({}).toArray()) {
        if (!(a.platform in AUTO_PLATFORMS) || !a.config) continue;
        const config = lockConfig(a.domain, a.platform, a.config);
        if (JSON.stringify(config) === JSON.stringify(a.config)) continue;
        // only if nobody has saved it again meanwhile
        const r = await db.collection(SOCIAL_ACCOUNTS).updateOne({ _id: a._id, config: a.config }, { $set: { config } });
        changed += r?.modifiedCount ?? 0;
    }
    return changed;
}

export function isConnected(account: any): boolean {
    if (!account || !(account.platform in AUTO_PLATFORMS)) return false;
    return (AUTO_PLATFORMS[account.platform as AutoPlatform].fields as readonly (readonly string[])[]).every(([k]) => !!account.config?.[k]);
}

/** Posts one share record now; records the outcome on it. Never throws. */
export async function postShare(db: any, share: any, fetchFn: Fetch, now: Date = new Date()) {
    const account = await db.collection(SOCIAL_ACCOUNTS).findOne({ domain: share.domain, platform: share.platform });
    let set: any;
    try {
        if (!isConnected(account)) throw new Error(`${(AUTO_PLATFORMS as any)[share.platform]?.label ?? share.platform} is not connected: save its account details in Settings → Share to other places.`);
        const send: any = SENDERS[share.platform as AutoPlatform];
        const url = await send(
            { platform: share.platform, ...openConfig(share.domain, share.platform, account.config) },
            share.text,
            { title: share.title, summary: share.summary, link: share.link, imageUrl: share.imageUrl },
            timed(fetchFn),
            now,
        );
        set = { status: "posted", postedAt: now, url, error: "" };
    } catch (err: any) {
        set = { status: "failed", error: String(err?.message || err).slice(0, 500), failedAt: now };
    }
    await db.collection(SOCIAL_POSTS).updateOne({ _id: share._id }, { $set: set });
    return { ...share, ...set };
}

/** Posts every share whose time has come. A share is claimed first, so two workers never post it twice. */
export async function runShares(db: any, fetchFn: Fetch = (globalThis as any).fetch, now: Date = new Date()) {
    const done: any[] = [];
    // A share left "posting" by a program that stopped part way is shown as failed, so it can be checked and tried again.
    await db.collection(SOCIAL_POSTS).updateMany(
        { status: "posting", startedAt: { $lt: new Date(now.getTime() - STUCK_AFTER_MS) } },
        {
            $set: {
                status: "failed",
                failedAt: now,
                error: "Stopped part way. It may or may not have gone out: look before trying again.",
            },
        },
    );
    // eslint-disable-next-line no-constant-condition
    while (true) {
        const claimed = await db
            .collection(SOCIAL_POSTS)
            .findOneAndUpdate(
                { status: "scheduled", scheduledAt: { $lte: now } },
                { $set: { status: "posting", startedAt: now } },
                { returnDocument: "after" },
            );
        const share = claimed?.value !== undefined ? claimed.value : claimed;
        if (!share) break;
        done.push(await postShare(db, share, fetchFn, now));
    }
    return done;
}
