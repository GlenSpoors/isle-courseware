/**
 * Which pictures the resizer (/_next/image) may fetch. With IMAGE_HOSTS set (the live server), only pictures of this
 * site, of the listed hosts and YouTube's thumbnails; otherwise anyone could make this server fetch and resize any
 * picture on the internet. Without IMAGE_HOSTS nothing is restricted (development).
 */
const ALWAYS = ["img.youtube.com"];

export function allowedPicture(
    url: string | null,
    ownHost: string | null,
    list = process.env.IMAGE_HOSTS,
) {
    if (!list || !url) return true; // (without an address the resizer gives its own answer)
    if (url.startsWith("/")) return !/^\/[\\/]/.test(url);
    try {
        const address = new URL(url);
        if (!["http:", "https:"].includes(address.protocol)) return false;
        const allowed = [...list.split(","), ...ALWAYS, ownHost || ""]
            .map((host) => host.trim().toLowerCase())
            .filter(Boolean);
        return allowed.includes(address.host.toLowerCase());
    } catch {
        return false;
    }
}
