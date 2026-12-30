import { NextRequest } from "next/server";
import { UIConstants as constants } from "@courselit/common-models";
import { checkPermission } from "@courselit/utils";
import User from "@models/User";
import DomainModel, { Domain } from "@models/Domain";
import { auth } from "@/auth";
import { ReportFileModel, ReportModel } from "@/models/Report";

/** A report's proof file, for people who manage the site or its users only: GET /api/reports/file?id=<report>&n=<1–6>. */
export async function GET(req: NextRequest) {
    const domain = await DomainModel.findOne<Domain>({ name: req.headers.get("domain") });
    if (!domain) return Response.json({ message: "Domain not found" }, { status: 404 });
    const session = await auth.api.getSession({ headers: req.headers });
    const user: any = session ? await User.findOne({ email: session.user!.email, domain: domain._id, active: true }).lean() : null;
    if (!user) return Response.json({}, { status: 401 });
    if (!checkPermission(user.permissions, [constants.permissions.manageSite, constants.permissions.manageUsers])) {
        return Response.json({ message: "Not allowed" }, { status: 403 });
    }
    const id = req.nextUrl.searchParams.get("id") || "", n = Number(req.nextUrl.searchParams.get("n"));
    if (!/^[a-f0-9]{24}$/.test(id) || !(n >= 1 && n <= 6)) return Response.json({ message: "Bad request" }, { status: 400 });
    const rep: any = await ReportModel.findOne({ _id: id, domain: domain._id }, { files: 1 }).lean();
    const info = rep?.files.find((f: any) => f.n === n);
    const file: any = info ? await ReportFileModel.findOne({ report: rep._id, n }).lean() : null;
    if (!file) return Response.json({ message: "Not found" }, { status: 404 });
    const data = Buffer.from(file.data.buffer ?? file.data);
    return new Response(new Uint8Array(data), {
        headers: {
            "Content-Type": file.type,
            "Content-Length": String(data.length),
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Disposition": `inline; filename="report-${id}-${n}"`,
        },
    });
}
