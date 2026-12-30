import { NextRequest } from "next/server";
import { responses } from "@/config/strings";
import { UIConstants as constants } from "@courselit/common-models";
import { checkPermission } from "@courselit/utils";
import User from "@models/User";
import DomainModel, { Domain } from "@models/Domain";
import SharedMediaModel from "@/models/SharedMedia";
import { auth } from "@/auth";
import { MediaLit } from "medialit";
import { findUses, moveUses } from "@/lib/media-uses";

/**
 * The Files page (/dashboard/files): every file the site keeps, where each is used, and Replace / Delete.
 * Only people who manage the site may look.
 *   GET    /api/media/files                  → { items: [{ mediaId, …, uses: [{kind, name, keep}] }] }
 *   POST   /api/media/files {from, to}       → moves every use of `from` to the newly uploaded `to` → { changed }
 *   DELETE /api/media/files {mediaId}        → deletes a file that nothing uses
 */
const PER_PAGE = 100;
const MAX_PAGES = 50;

async function who(req: NextRequest) {
    const domain = await DomainModel.findOne<Domain>({ name: req.headers.get("domain") });
    if (!domain) return { error: Response.json({ message: "Domain not found" }, { status: 404 }) };
    const session = await auth.api.getSession({ headers: req.headers });
    const user = session
        ? await User.findOne({ email: session.user!.email, domain: domain._id, active: true })
        : null;
    if (!user) return { error: Response.json({}, { status: 401 }) };
    if (!checkPermission(user.permissions, [constants.permissions.manageSite])) {
        return { error: Response.json({ message: responses.action_not_allowed }, { status: 403 }) };
    }
    return { domain, user };
}

const client = () => new MediaLit({ apiKey: process.env.MEDIALIT_APIKEY, endpoint: process.env.MEDIALIT_SERVER });
const ours = (m: any, domain: Domain) => m && (m.group || "") === domain.name;
const fields = (m: any) => {
    const { mediaId, originalFileName, mimeType, size, access, file, thumbnail, caption, createdAt } = m;
    return { mediaId, originalFileName, mimeType, size, access, file, thumbnail, caption, createdAt };
};
const busy = () => Response.json({ message: "The file service did not answer. Please try again." }, { status: 500 });

export async function GET(req: NextRequest) {
    const r = await who(req);
    if (r.error) return r.error;
    try {
        const all: any[] = [];
        for (let page = 1; page <= MAX_PAGES; page++) {
            const list: any[] = await client().list(page, PER_PAGE, { group: r.domain!.name });
            all.push(...list.filter((m) => ours(m, r.domain!)));
            if (list.length < PER_PAGE) break;
        }
        const uses = await findUses(r.domain!._id as any, all.map((m) => m.mediaId));
        const shared = new Set(
            (await SharedMediaModel.find({ domain: r.domain!._id }, { mediaId: 1 }).lean()).map((s: any) => s.mediaId),
        );
        const items = all.map((m) => ({ ...fields(m), shared: shared.has(m.mediaId), uses: uses.get(m.mediaId) || [] }));
        return Response.json({ items });
    } catch {
        return busy();
    }
}

export async function POST(req: NextRequest) {
    const r = await who(req);
    if (r.error) return r.error;
    const { from, to } = await req.json().catch(() => ({}));
    if (typeof from !== "string" || typeof to !== "string" || !from || !to || from === to) {
        return Response.json({ message: "Bad request" }, { status: 400 });
    }
    try {
        const old: any = await client().get(from);
        let neu: any = await client().get(to);
        if (!ours(old, r.domain!) || !ours(neu, r.domain!)) {
            return Response.json({ message: responses.action_not_allowed }, { status: 403 });
        }
        if ((old.access || "") !== (neu.access || "")) {
            return Response.json({ message: "The new file must be public or private like the old one." }, { status: 400 });
        }
        neu = (await client().seal(to)) || neu;
        const changed = await moveUses(r.domain!._id as any, fields(old), fields(neu));
        if (await SharedMediaModel.exists({ mediaId: from })) {
            await SharedMediaModel.updateOne(
                { mediaId: to },
                { $setOnInsert: { domain: r.domain!._id, mediaId: to } },
                { upsert: true },
            );
        }
        return Response.json({ changed, media: fields(neu) });
    } catch {
        return busy();
    }
}

export async function DELETE(req: NextRequest) {
    const r = await who(req);
    if (r.error) return r.error;
    const { mediaId } = await req.json().catch(() => ({}));
    if (typeof mediaId !== "string" || !mediaId) return Response.json({ message: "Bad request" }, { status: 400 });
    try {
        const media: any = await client().get(mediaId);
        if (!ours(media, r.domain!)) return Response.json({ message: responses.action_not_allowed }, { status: 403 });
        const uses = (await findUses(r.domain!._id as any, [mediaId])).get(mediaId) || [];
        if (uses.length) {
            return Response.json({ message: "This file is still used, so it was kept." }, { status: 409 });
        }
        await client().delete(mediaId);
        await SharedMediaModel.deleteOne({ mediaId });
        return Response.json({ deleted: true });
    } catch {
        return busy();
    }
}
