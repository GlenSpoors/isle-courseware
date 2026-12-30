/**
 * Reads a file from an address someone typed into a setting. Only the public internet: an address that leads to this server's own
 * network (its database, a router, a cloud provider's inside pages) is refused, checked on the very connection that is made, so a name
 * that changes where it points between the check and the reading does not get through. Only https, and only its usual port, so that nobody
 * on the way can change the file and this server can't be made to knock on other doors. OUTSIDE_FETCH_PRIVATE=on allows all of these, for
 * trying things on one's own computer.
 *
 * OUTSIDE_HOSTS, for the person who runs the server: the only sites that may be read ("www.example.com, *.example.org"; a name also
 * stands for itself with or without "www."), or "none" to switch the reading off. Empty: any public site. A redirect is held to it too.
 */
import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";

// Two lists: in one, a range for IPv6 would also match IPv4 addresses.
const inside = new net.BlockList();
const inside6 = new net.BlockList();
for (const [address, bits] of [
    ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24],
    ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
] as [string, number][]) inside.addSubnet(address, bits, "ipv4");
// Only 2000::/3 is the public internet; inside it, the ranges that carry an IPv4 address in them are refused too.
inside6.addSubnet("::", 3, "ipv6");
inside6.addSubnet("4000::", 2, "ipv6");
inside6.addSubnet("8000::", 1, "ipv6");
inside6.addSubnet("2002::", 16, "ipv6");
inside6.addSubnet("2001::", 23, "ipv6");
inside6.addSubnet("2001:db8::", 32, "ipv6");

export const isInside = (address: string): boolean => {
    const kind = net.isIP(address);
    return !kind || (kind === 6 ? inside6.check(address, "ipv6") : inside.check(address, "ipv4"));
};
const allowed = (address: string) => process.env.OUTSIDE_FETCH_PRIVATE === "on" || !isInside(address);
const refused = () => new Error("That address is not on the public internet.");

/** Throws when the server's settings do not let this site be read. */
function permitted(url: URL) {
    const list = String(process.env.OUTSIDE_HOSTS || "").toLowerCase().split(/[\s,;]+/).filter(Boolean);
    if (list.length) {
        if (list.includes("none")) throw new Error("Reading other sites is switched off on this server.");
        const bare = (name: string) => name.replace(/\.$/, "").replace(/^www\./, "");
        const host = url.hostname.toLowerCase().replace(/\.$/, "");
        if (!list.some((one) => (one.startsWith("*.") ? host.endsWith(one.slice(1)) : bare(host) === bare(one)))) throw new Error("This server may not read that site. Whoever runs it can add it (OUTSIDE_HOSTS).");
    }
    if (process.env.OUTSIDE_FETCH_PRIVATE === "on") return;
    if (url.protocol !== "https:") throw new Error("The address must start with https://");
    if (url.port) throw new Error("The address may not name a port.");
}

const lookup = (name: string, options: any, done: any) =>
    dns.lookup(name, { ...options, all: true }, (e, found: any) => {
        if (e) return done(e);
        const good = found.filter((f: any) => allowed(f.address));
        if (!good.length) return done(refused());
        return options?.all ? done(null, good) : done(null, good[0].address, good[0].family);
    });

/** The text at a web address: at most `maxBytes`, within `timeoutMs` altogether, following up to three redirects. Throws when it cannot. */
export async function readOutside(address: string, maxBytes: number, timeoutMs = 8000, accept = "*/*"): Promise<string> {
    const until = Date.now() + timeoutMs;
    let url = new URL(address);
    for (let hop = 0; hop < 4; hop++) {
        if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw refused();
        const host = url.hostname.replace(/^\[|\]$/g, "");
        if (net.isIP(host) && !allowed(host)) throw refused();
        permitted(url);
        const got = await one(url, maxBytes, until - Date.now(), accept);
        if ("text" in got) return got.text;
        url = new URL(got.to, url);
    }
    throw new Error("It redirects too many times.");
}

function one(url: URL, maxBytes: number, ms: number, accept: string): Promise<{ text: string } | { to: string }> {
    return new Promise((resolve, reject) => {
        if (ms <= 0) return reject(new Error("It took too long to answer."));
        const request = (url.protocol === "https:" ? https : http).get(
            url,
            { lookup, agent: false, headers: { Accept: accept, "Accept-Encoding": "identity" } } as any,
            (answer) => {
                const status = answer.statusCode || 0;
                if (status >= 300 && status < 400 && answer.headers.location) {
                    answer.destroy();
                    clearTimeout(timer);
                    return resolve({ to: answer.headers.location });
                }
                if (status !== 200) return fail(new Error(`It answered ${status}.`));
                const parts: Buffer[] = [];
                let size = 0;
                answer.on("data", (part: Buffer) => {
                    size += part.length;
                    if (size > maxBytes) return fail(new Error("The file is too big."));
                    parts.push(part);
                });
                answer.on("end", () => {
                    clearTimeout(timer);
                    resolve({ text: Buffer.concat(parts as any).toString("utf8") });
                });
                answer.on("error", fail);
            },
        );
        const fail = (e: Error) => {
            clearTimeout(timer);
            request.destroy();
            reject(e);
        };
        const timer = setTimeout(() => fail(new Error("It took too long to answer.")), ms);
        request.on("error", fail);
    });
}
