import { NextRequest } from "next/server";
import { UIConstants } from "@courselit/common-models";
import { checkPermission } from "@courselit/utils";
import { connectionsOf, readCalendar, saveConnections } from "@/lib/connections";
import { PRIVATE_HEADERS as headers } from "@/lib/private-headers";
import { fromOwnPage, personAsking, siteOf } from "@/lib/who";

/**
 * The Connections page, for people who manage the site:
 *   GET                                 { calendars, links }
 *   POST { action: "save", calendars, links }
 *   POST { action: "try", url }         how many events that calendar has, or why it cannot be read
 */
const refuse = (message: string, status = 400) => Response.json({ message }, { status, headers });

async function site(req: NextRequest) {
    const domain = await siteOf(req);
    const user = domain ? await personAsking(req, domain) : null;
    return user && checkPermission(user.permissions, [UIConstants.permissions.manageSite]) ? domain : null;
}

export async function GET(req: NextRequest) {
    const domain = await site(req);
    return domain ? Response.json(await connectionsOf(domain._id), { headers }) : refuse("Not allowed", 403);
}

export async function POST(req: NextRequest) {
    if (!(await fromOwnPage(req))) return refuse("Not allowed", 403);
    const domain = await site(req);
    if (!domain) return refuse("Not allowed", 403);
    try {
        const raw = await req.text();
        if (raw.length > 100_000) return refuse("That is too much.");
        const input = JSON.parse(raw);
        if (input.action === "save") return Response.json(await saveConnections(domain._id, input), { headers });
        if (input.action === "try") {
            const url = String(input.url || "").trim().replace(/^webcal:/i, "https:");
            if (!/^https?:\/\//i.test(url)) return refuse("The address must start with https://");
            return Response.json({ events: (await readCalendar(url)).length }, { headers });
        }
        return refuse("Not understood.");
    } catch (e: any) {
        return refuse(e instanceof SyntaxError ? "Not understood." : e.message || "Something went wrong.");
    }
}
