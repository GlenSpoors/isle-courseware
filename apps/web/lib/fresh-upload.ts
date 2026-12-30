import { getMedia, sealMedia } from "@/services/medialit";

/**
 * A file a member has just uploaded is held by the file store as temporary until something keeps it ("seals" it), and
 * its address then has the form …/i/<mediaId>/… . Files already in use (a lesson's video, a product picture, another
 * member's post) have been sealed and live under …/p/<mediaId>/… . Posts made by members may only take fresh uploads,
 * so nobody can attach (and, by deleting the post, delete) a file that belongs to something else.
 */
export function isFreshUpload(media: any, mediaId: string): boolean {
    if (!media?.file || media.mediaId !== mediaId) return false;
    try {
        return new URL(media.file).pathname.includes(`/i/${mediaId}/`);
    } catch {
        return false;
    }
}

export async function sealFreshUpload(mediaId: string) {
    let media: any = null;
    try {
        media = await getMedia(mediaId);
    } catch {
        /* unknown file */
    }
    if (!isFreshUpload(media, mediaId)) {
        throw new Error("Only files you have just uploaded can be added.");
    }
    return sealMedia(mediaId);
}

/** Whether an address is one of the site's own sealed files (…/p/<mediaId>/…), checked with the file store. */
export async function isOwnFile(url: string): Promise<boolean> {
    let id = "";
    try {
        const m = /\/p\/([A-Za-z0-9_-]+)\//.exec(new URL(url).pathname);
        id = m ? m[1] : "";
    } catch {
        return false;
    }
    if (!id) return false;
    try {
        const media: any = await getMedia(id);
        const clean = (u: string) => String(u || "").split("?")[0];
        return !!media?.file && clean(media.file) === clean(url);
    } catch {
        return false;
    }
}
