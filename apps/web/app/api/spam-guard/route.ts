import { NextRequest } from "next/server";
import { responses } from "@/config/strings";
import { UIConstants as constants } from "@courselit/common-models";
import { checkPermission } from "@courselit/utils";
import User from "@models/User";
import DomainModel, { Domain } from "@models/Domain";
import { auth } from "@/auth";
import { HeldFormModel, SpamBlockModel } from "@/models/SpamGuard";
import { domainOf } from "@/lib/spam-guard";
import { sendContactMail } from "@/lib/contact-mail";

/**
 * Dashboard → Held and blocked (people who manage the site only).
 *   GET  /api/spam-guard                                   → { held, blocks }
 *   POST /api/spam-guard {action: release|delete, id}      a held form
 *   POST /api/spam-guard {action: block, kind, value|fromHeld, note}
 *   POST /api/spam-guard {action: unblock, id}
 */
async function who(req: NextRequest) {
    const domain = await DomainModel.findOne<Domain>({ name: req.headers.get("domain") });
    if (!domain) return { error: Response.json({ message: "Domain not found" }, { status: 404 }) };
    const session = await auth.api.getSession({ headers: req.headers });
    const user = session ? await User.findOne({ email: session.user!.email, domain: domain._id, active: true }) : null;
    if (!user) return { error: Response.json({}, { status: 401 }) };
    if (!checkPermission(user.permissions, [constants.permissions.manageSite])) {
        return { error: Response.json({ message: responses.action_not_allowed }, { status: 403 }) };
    }
    return { domain };
}

const summary = (d: Record<string, string>) =>
    [d.name, d.message, d.page ? `(page: ${d.page})` : ""].filter(Boolean).join(" · ").slice(0, 600);
const LABELS: Record<string, string> = { contact: "Website contact form", signup: "Sign-up" };

export async function GET(req: NextRequest) {
    const r = await who(req);
    if (r.error) return r.error;
    const held = await HeldFormModel.find({ domain: r.domain!._id }).sort({ createdAt: -1 }).limit(300).lean();
    const blocks = await SpamBlockModel.find({ domain: r.domain!._id }).sort({ createdAt: -1 }).lean();
    return Response.json({
        held: held.map((h: any) => ({
            id: String(h._id),
            label: LABELS[h.form] || h.form,
            email: h.email,
            ip: h.ip,
            reasons: h.reasons,
            at: h.createdAt,
            summary: summary(h.data || {}),
        })),
        blocks: blocks.map((b: any) => ({ id: String(b._id), kind: b.kind, value: b.value, note: b.note, hits: b.hits, at: b.createdAt })),
    });
}

export async function POST(req: NextRequest) {
    const r = await who(req);
    if (r.error) return r.error;
    const b = await req.json().catch(() => ({}));
    const dom = r.domain!._id;
    const bad = (message: string, status = 400) => Response.json({ message }, { status });
    const idOk = (v: unknown) => typeof v === "string" && /^[a-f0-9]{24}$/.test(v);
    if (b.action === "release" || b.action === "delete") {
        if (!idOk(b.id)) return bad("Bad request");
        const h: any = await HeldFormModel.findOne({ _id: b.id, domain: dom }).lean();
        if (!h) return bad("Not found", 404);
        if (b.action === "release" && h.form === "contact") {
            const ok = await sendContactMail(r.domain, h.data);
            if (!ok) return bad("Messages cannot be received at the moment (no business email).");
        }
        await HeldFormModel.deleteOne({ _id: h._id });
        return Response.json({ ok: true });
    }
    if (b.action === "block") {
        let kind = String(b.kind || "");
        let value = String(b.value || "").trim().toLowerCase();
        if (b.fromHeld) {
            if (!idOk(b.fromHeld)) return bad("Bad request");
            const h: any = await HeldFormModel.findOne({ _id: b.fromHeld, domain: dom }).lean();
            if (!h) return bad("Not found", 404);
            value = kind === "email" ? h.email : kind === "domain" ? domainOf(h.email) : kind === "ip" ? h.ip : "";
        }
        if (kind === "domain") value = value.replace(/^.*@/, "");
        if (!["email", "domain", "ip"].includes(kind) || !value || value.length > 250) {
            return bad("Give an email address, a domain or an internet address.");
        }
        await SpamBlockModel.updateOne(
            { domain: dom, kind, value } as any,
            { $setOnInsert: { domain: dom, kind, value, note: String(b.note || "").slice(0, 200), hits: 0 } },
            { upsert: true },
        );
        // Held forms from what was just blocked go too.
        const q = kind === "email" ? { email: value } : kind === "ip" ? { ip: value } : { email: { $regex: `[@.]${value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$` } };
        await HeldFormModel.deleteMany({ domain: dom, ...q });
        return Response.json({ ok: true });
    }
    if (b.action === "unblock") {
        if (!idOk(b.id)) return bad("Bad request");
        await SpamBlockModel.deleteOne({ _id: b.id, domain: dom });
        return Response.json({ ok: true });
    }
    return bad("Bad request");
}
