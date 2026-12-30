import { NextRequest } from "next/server";
import { auth } from "@/auth";
import DomainModel, { Domain } from "@models/Domain";
import UserModel from "@models/User";
import { checkPermission } from "@courselit/utils";
import constants from "@/config/constants";
import { extractTool, storeTool, sweepOrphanTools } from "@/lib/hosted-tool";

const { permissions } = constants;

/**
 * POST (multipart, field "file"): upload an HTML tool (.html or .zip). Only people who can manage
 * courses. Returns { toolId, entry, fileCount, bytes }; the lesson then saves the toolId.
 */
export async function POST(req: NextRequest) {
    const domain = await DomainModel.findOne<Domain>({
        name: req.headers.get("domain"),
    });
    if (!domain) {
        return Response.json({ message: "Domain not found" }, { status: 404 });
    }
    const session = await auth.api.getSession({ headers: req.headers });
    if (!session) {
        return Response.json({ message: "Unauthorized" }, { status: 401 });
    }
    const user: any = await UserModel.findOne({
        email: session.user?.email,
        domain: domain._id,
        active: true,
    });
    if (
        !user ||
        !checkPermission(user.permissions, [
            permissions.manageAnyCourse,
            permissions.manageCourse,
        ])
    ) {
        return Response.json({ message: "Forbidden" }, { status: 403 });
    }

    try {
        const form = await req.formData();
        const file = form.get("file");
        if (!(file instanceof File)) {
            return Response.json({ message: "No file." }, { status: 400 });
        }
        const tool = extractTool(file.name, Buffer.from(await file.arrayBuffer()));
        const toolId = await storeTool(domain._id, tool);
        void sweepOrphanTools(domain._id);
        return Response.json({
            toolId,
            entry: tool.entry,
            fileCount: tool.files.length,
            bytes: tool.bytes,
        });
    } catch (err: any) {
        return Response.json(
            { message: err?.message || "Could not read that file." },
            { status: 400 },
        );
    }
}
