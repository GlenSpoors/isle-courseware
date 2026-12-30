import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { UIConstants as constants } from "@courselit/common-models";
import { checkPermission, getEmailFrom } from "@courselit/utils";
import User from "@models/User";
import DomainModel, { Domain } from "@models/Domain";
import { auth } from "@/auth";
import { REPORT_STATUSES, REPORT_TYPES, ReportFileModel, ReportModel } from "@/models/Report";
import { MAX_REPORT_BYTES, MAX_REPORT_FILES, proofKind } from "@/lib/report-files";
import { addMailJob } from "@/services/queue";
import { brandedEmail, escapeHtml } from "@/lib/email-brand";

/**
 * Members' reports (Dashboard → Report a problem) and the owner's list (Dashboard → Reports).
 *   GET   /api/reports              your own reports, and where each is up to
 *   GET   /api/reports?all=1        every report (people who manage the site or its users): abuse first, then the oldest open
 *   POST  /api/reports              form data: type, subject, link, text, files (up to 6 pictures or PDFs, 5 MB each)
 *   PATCH /api/reports {id, status?, note?}   (managers)
 * Proof files open at /api/reports/file?id=&n= for managers only.
 */
const OPEN = new Set(["unviewed", "viewed", "mediation"]);
const label = (list: readonly (readonly [string, string])[], k: string) => list.find(([v]) => v === k)?.[1] ?? k;
const clean = (v: unknown, max: number) =>
    String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max);

async function who(req: NextRequest) {
    const domain = await DomainModel.findOne<Domain>({ name: req.headers.get("domain") });
    if (!domain) return { error: Response.json({ message: "Domain not found" }, { status: 404 }) };
    const session = await auth.api.getSession({ headers: req.headers });
    const user: any = session ? await User.findOne({ email: session.user!.email, domain: domain._id, active: true }).lean() : null;
    if (!user) return { error: Response.json({ message: "Sign in first." }, { status: 401 }) };
    const manager = checkPermission(user.permissions, [constants.permissions.manageSite, constants.permissions.manageUsers]);
    return { domain, user, manager };
}

export async function GET(req: NextRequest) {
    const r = await who(req);
    if (r.error) return r.error;
    const dom = r.domain!._id;
    const all = req.nextUrl.searchParams.get("all") === "1";
    if (!all) {
        const mine: any[] = await ReportModel.find({ domain: dom, by: r.user.userId }).sort({ createdAt: -1 }).lean();
        return Response.json({
            types: REPORT_TYPES,
            reports: mine.map((x) => ({ id: String(x._id), type: label(REPORT_TYPES, x.type), subject: x.subject, status: label(REPORT_STATUSES, x.status), files: x.files.length, at: x.createdAt })),
        });
    }
    if (!r.manager) return Response.json({ message: "Not allowed" }, { status: 403 });
    const list: any[] = await ReportModel.find({ domain: dom }).sort({ createdAt: 1 }).limit(1000).lean();
    const counts = new Map<string, number>();
    for (const x of list) counts.set(x.by, (counts.get(x.by) || 0) + 1);
    const rank = (x: any) => [OPEN.has(x.status) ? 0 : 1, x.type === "abuse" ? 0 : 1, x.status === "unviewed" ? 0 : 1];
    list.sort((p, q) => {
        const a = rank(p), b = rank(q);
        for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
        return OPEN.has(p.status) ? +p.createdAt - +q.createdAt : +q.createdAt - +p.createdAt;
    });
    return Response.json({
        types: REPORT_TYPES,
        statuses: REPORT_STATUSES,
        reports: list.map((x) => ({
            id: String(x._id),
            type: x.type,
            typeLabel: label(REPORT_TYPES, x.type),
            subject: x.subject,
            link: x.link,
            text: x.text,
            by: x.by,
            byName: x.byName,
            byEmail: x.byEmail,
            reporterReports: counts.get(x.by) || 0,
            files: x.files.map((f: any) => ({ n: f.n, name: f.name, type: f.type, size: f.size })),
            status: x.status,
            note: x.note,
            history: x.history,
            at: x.createdAt,
        })),
    });
}

export async function POST(req: NextRequest) {
    const r = await who(req);
    if (r.error) return r.error;
    const dom = r.domain!._id;
    const bad = (message: string, status = 400) => Response.json({ message }, { status });
    const today = await ReportModel.countDocuments({ domain: dom, by: r.user.userId, createdAt: { $gt: new Date(Date.now() - 24 * 3600e3) } });
    if (today >= 8) return bad("That is a lot of reports for one day. Please write to us instead.", 429);
    const form = await req.formData().catch(() => null);
    if (!form) return bad("Bad request");
    const subject = clean(form.get("subject"), 150), text = clean(form.get("text"), 6000);
    if (!subject || text.length < 10) return bad("Say who or what it is about, and what happened.");
    const type = REPORT_TYPES.some(([v]) => v === form.get("type")) ? String(form.get("type")) : "other";
    let link = clean(form.get("link"), 500);
    if (link && !/^https?:\/\//i.test(link)) link = "";
    const uploads = form.getAll("files").filter((f): f is File => typeof f === "object" && "arrayBuffer" in f && f.size > 0);
    if (uploads.length > MAX_REPORT_FILES) return bad(`Up to ${MAX_REPORT_FILES} files, please.`);
    const files: { n: number; name: string; type: string; size: number; sha256: string; data: Buffer }[] = [];
    for (let i = 0; i < uploads.length; i++) {
        const f = uploads[i];
        if (f.size > MAX_REPORT_BYTES) return bad(`${clean(f.name, 80) || "A file"} is larger than 5 MB.`);
        const bytes = new Uint8Array(await f.arrayBuffer());
        const kind = proofKind(bytes);
        if (!kind) return bad(`${clean(f.name, 80) || "A file"} is not a picture (JPEG, PNG, WebP) or a PDF.`);
        const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
        files.push({ n: i + 1, name: clean(f.name, 120) || `file-${i + 1}`, type: kind, size: bytes.length, sha256, data: Buffer.from(bytes) });
    }
    const report = await ReportModel.create({
        domain: dom,
        by: r.user.userId,
        byName: clean(r.user.name, 100) || r.user.email,
        byEmail: r.user.email,
        type,
        subject,
        link,
        text,
        files: files.map(({ data, ...info }) => info),
        status: "unviewed",
        note: "",
        history: [],
    });
    for (const f of files) await ReportFileModel.create({ domain: dom, report: report._id, n: f.n, type: f.type, data: f.data });

    const to = (r.domain as any)?.settings?.businessEmail || (r.domain as any)?.email;
    if (to) {
        const site = (r.domain as any).settings?.title || (r.domain as any).name;
        const base = `${req.nextUrl.protocol}//${req.headers.get("host")}`;
        await addMailJob({
            to: [to],
            subject: `${type === "abuse" ? "ABUSE report" : "Report"} from a member: ${subject}`,
            body: brandedEmail({
                siteTitle: site,
                bodyHtml: `<p style="margin:0 0 10px"><strong>${escapeHtml(r.user.name || r.user.email)}</strong> has sent a report: ${escapeHtml(label(REPORT_TYPES, type))}, about ${escapeHtml(subject)}.</p><p style="margin:0"><a href="${escapeHtml(base)}/dashboard/reports">Read it on your dashboard</a> (Reports).</p>`,
            }),
            from: getEmailFrom({ name: site, email: process.env.EMAIL_FROM || "" }),
        }).catch(() => {});
    }
    return Response.json({ ok: true, id: String(report._id) });
}

export async function PATCH(req: NextRequest) {
    const r = await who(req);
    if (r.error) return r.error;
    if (!r.manager) return Response.json({ message: "Not allowed" }, { status: 403 });
    const b = await req.json().catch(() => ({}));
    if (typeof b.id !== "string" || !/^[a-f0-9]{24}$/.test(b.id)) return Response.json({ message: "Bad request" }, { status: 400 });
    const rep = await ReportModel.findOne({ _id: b.id, domain: r.domain!._id });
    if (!rep) return Response.json({ message: "Not found" }, { status: 404 });
    if (b.status !== undefined) {
        if (!REPORT_STATUSES.some(([v]) => v === b.status)) return Response.json({ message: "Unknown status" }, { status: 400 });
        if (b.status !== rep.status) {
            rep.history.push({ at: new Date(), from: rep.status, to: b.status });
            rep.status = b.status;
        }
    }
    if (b.note !== undefined) rep.note = clean(b.note, 4000);
    await rep.save();
    return Response.json({ ok: true });
}
