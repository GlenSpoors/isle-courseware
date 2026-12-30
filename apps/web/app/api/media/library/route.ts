import { NextRequest } from "next/server";
import { responses } from "@/config/strings";
import { UIConstants as constants } from "@courselit/common-models";
import { checkPermission } from "@courselit/utils";
import User from "@models/User";
import DomainModel, { Domain } from "@models/Domain";
import SharedMediaModel from "@/models/SharedMedia";
import { auth } from "@/auth";
import { MediaLit } from "medialit";

/**
 * The picture library: the site's public pictures, to pick one again instead of uploading it twice.
 * Only people who edit the site's content may look; only public pictures of this site are ever listed.
 *   GET  /api/media/library?page=1      → { items, hasMore }
 *   POST /api/media/library {mediaId}   → the picture, marked as shared so that removing it from one place keeps the file
 */
const PER_PAGE = 24;

async function who(req: NextRequest) {
    const domain = await DomainModel.findOne<Domain>({ name: req.headers.get("domain") });
    if (!domain) return { error: Response.json({ message: "Domain not found" }, { status: 404 }) };
    const session = await auth.api.getSession({ headers: req.headers });
    const user = session
        ? await User.findOne({ email: session.user!.email, domain: domain._id, active: true })
        : null;
    if (!user) return { error: Response.json({}, { status: 401 }) };
    const p = constants.permissions;
    if (!checkPermission(user.permissions, [p.manageSite, p.manageAnyCourse, p.manageCourse])) {
        return { error: Response.json({ message: responses.action_not_allowed }, { status: 403 }) };
    }
    return { domain, user };
}

const client = () => new MediaLit({ apiKey: process.env.MEDIALIT_APIKEY, endpoint: process.env.MEDIALIT_SERVER });
const isOurPicture = (m: any, domain: Domain) =>
    m && m.access === "public" && /^image\//.test(m.mimeType || "") && (m.group || "") === domain.name;

/** The list gives only the thumbnail (which the file store makes 16:9, so it distorts); the full picture sits beside it as main.<ext>. */
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" };
const originalOf = (m: any): string | undefined => {
    const ext = EXT[m.mimeType];
    return ext && /\/thumb\.webp$/.test(m.thumbnail || "") ? m.thumbnail.replace(/thumb\.webp$/, `main.${ext}`) : undefined;
};

export async function GET(req: NextRequest) {
    const r = await who(req);
    if (r.error) return r.error;
    const page = Math.max(parseInt(req.nextUrl.searchParams.get("page") || "1") || 1, 1);
    try {
        const list: any[] = await client().list(page, PER_PAGE, { access: "public", group: r.domain!.name });
        const items = list
            .filter((m) => isOurPicture(m, r.domain!))
            .map((m) => ({
                mediaId: m.mediaId,
                originalFileName: m.originalFileName,
                mimeType: m.mimeType,
                thumbnail: m.thumbnail,
                file: m.file || originalOf(m),
                caption: m.caption || "",
                createdAt: m.createdAt,
            }));
        return Response.json({ items, hasMore: list.length === PER_PAGE });
    } catch {
        return Response.json({ message: "The file service did not answer. Please try again." }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    const r = await who(req);
    if (r.error) return r.error;
    const { mediaId } = await req.json().catch(() => ({}));
    if (typeof mediaId !== "string" || !mediaId) return Response.json({ message: "Bad request" }, { status: 400 });
    try {
        const media: any = await client().get(mediaId);
        if (!isOurPicture(media, r.domain!)) {
            return Response.json({ message: responses.action_not_allowed }, { status: 403 });
        }
        await SharedMediaModel.updateOne(
            { mediaId },
            { $setOnInsert: { domain: r.domain!._id, mediaId } },
            { upsert: true },
        );
        // only the fields the forms send on (the file store also reports others, which the data interface would refuse)
        const { mediaId: id, originalFileName, mimeType, size, access, file, thumbnail, caption } = media;
        return Response.json({ media: { mediaId: id, originalFileName, mimeType, size, access, file, thumbnail, caption } });
    } catch {
        return Response.json({ message: "The file service did not answer. Please try again." }, { status: 500 });
    }
}
