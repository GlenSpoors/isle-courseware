import { NextRequest } from "next/server";
import { UIConstants } from "@courselit/common-models";
import { checkPermission } from "@courselit/utils";
import { invalidateDomainCache } from "@/lib/domain-cache";
import { applyFrame, menuFileAt, parseFrame } from "@/lib/menu-file";
import { readOutside } from "@/lib/outside-fetch";
import { PRIVATE_HEADERS as headers } from "@/lib/private-headers";
import { fromOwnPage, personAsking, siteOf } from "@/lib/who";
import { error } from "@/services/logger";

/**
 * Another website's menu and footer, brought into this site's header and footer (lib/menu-file.ts), for people who manage the site:
 *   POST { action: "read", url }                 the menu file at that address (or of the website at that address)
 *   POST { action: "preview"|"apply", frame, parts: { menu, socials, footer, look } }
 */
const MAX_BYTES = 100_000;
const refuse = (message: string, status = 400) => Response.json({ message }, { status, headers });

/** The parts of the shared header and footer that a menu file can change. */
const partsOf = (shared: any) => ({
    menu: shared?.header?.settings?.links || [],
    socials: shared?.footer?.settings?.socials || {},
    footer: shared?.footer?.settings?.sections || [],
    look: shared?.footer?.settings?.look || null,
});
const file = (input: unknown) => ({ kind: "site-frame", ...parseFrame(input) });

export async function POST(req: NextRequest) {
    try {
        if (!(await fromOwnPage(req))) return refuse("Not allowed", 403);
        const domain = await siteOf(req);
        const user = domain ? await personAsking(req, domain) : null;
        if (!user || !checkPermission(user.permissions, [UIConstants.permissions.manageSite])) return refuse("Not allowed", 403);
        const raw = await req.text();
        if (raw.length > MAX_BYTES * 2) return refuse("That file is too big.");
        const input = JSON.parse(raw);

        if (input.action === "read") {
            const typed = String(input.url || "").trim();
            if (!/^https?:\/\//i.test(typed) || !URL.canParse(typed)) return refuse("Type the website's full address, starting with https://");
            const url = menuFileAt(typed);
            let found: string;
            try {
                found = await readOutside(url, MAX_BYTES, 10_000, "application/json");
            } catch (e: any) {
                return refuse(`Could not read ${url}. ${e.message}`);
            }
            let read: unknown;
            try {
                read = JSON.parse(found);
            } catch {
                return refuse(`${url} is not a menu file. Give the website's own address, or the address of its site-frame.json.`);
            }
            return Response.json({ frame: file(read) }, { headers });
        }
        if (input.action !== "preview" && input.action !== "apply") return refuse("Not understood.");

        const frame = parseFrame(input.frame);
        const parts = { menu: !!input.parts?.menu, socials: !!input.parts?.socials, footer: !!input.parts?.footer, look: !!input.parts?.look };
        const host = String(req.headers.get("x-forwarded-host") || req.headers.get("host") || "");
        if (input.action === "preview") {
            return Response.json(
                { current: partsOf(domain.sharedWidgets), after: partsOf(applyFrame(domain.sharedWidgets, frame, parts, host)), frame: file(input.frame) },
                { headers },
            );
        }
        // The live header and footer, and the page editor's draft of them, so that publishing a page later does not put the old ones back.
        domain.sharedWidgets = applyFrame(domain.sharedWidgets, frame, parts, host);
        domain.draftSharedWidgets = applyFrame(domain.draftSharedWidgets, frame, parts, host);
        domain.markModified("sharedWidgets");
        domain.markModified("draftSharedWidgets");
        await domain.save();
        // Or the page editor would go on showing, and could save again, the old header for up to a minute.
        invalidateDomainCache(domain.name);
        return Response.json({ current: partsOf(domain.sharedWidgets) }, { headers });
    } catch (e: any) {
        if (e instanceof SyntaxError) return refuse("That file could not be read.");
        if (e.message?.startsWith("That is not")) return refuse(e.message);
        error(`Could not use a menu file: ${e.message}`, {});
        return refuse("Something went wrong.", 500);
    }
}
