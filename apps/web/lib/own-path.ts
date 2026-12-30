/**
 * An address from the browser's address bar that someone is to be sent on to, or "" when it is not a place on this site. Anyone can write
 * such a link, so only "/a/path" counts: not another website ("https://…", "//…", "/\…"), not a script ("javascript:…"), and nothing with
 * spaces or control characters, which browsers leave out before they read the address.
 */
export function ownPath(value: unknown): string {
    const path = Array.isArray(value) ? value[0] : value;
    return typeof path === "string" && path.length <= 2000 && /^\/(?![/\\])[^\\\s\u0000-\u001f\u007f]*$/.test(path) ? path : "";
}
