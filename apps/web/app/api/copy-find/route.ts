import { NextRequest } from "next/server";
import { auth } from "@/auth";
import DomainModel, { Domain } from "@models/Domain";
import UserModel from "@models/User";
import { checkPermission } from "@courselit/utils";
import constants from "@/config/constants";
import { findCopies } from "@/lib/copies";
import { NotReady } from "@/lib/copies/finisher";
import { siteHeaders } from "@/lib/large-body";
import { error } from "@/services/logger";
import connectToDatabase from "@/services/db";

const MOST = 200 * 1024 * 1024;
const refuse = (message: string, status: number) =>
    Response.json({ message }, { status });

/**
 * POST (a form with `file` and/or `text`, and for a picture optionally `original`, the same page of the original): which copy
 * it came from. For the people who run the site.
 */
export async function POST(req: NextRequest) {
    try {
        await connectToDatabase();
        const headers = await siteHeaders(req);
        const domain: any = headers
            ? await DomainModel.findOne<Domain>({ name: headers.get("domain") })
            : null;
        if (!domain) return refuse("Domain not found", 404);
        const session = await auth.api.getSession({ headers: headers! });
        const user: any = session
            ? await UserModel.findOne({
                  email: session.user?.email,
                  domain: domain._id,
                  active: true,
              })
            : null;
        if (
            !user ||
            !checkPermission(user.permissions, [
                constants.permissions.manageSettings,
            ])
        ) {
            return refuse("You are not allowed to do this", 403);
        }
        if (Number(req.headers.get("content-length")) > MOST) {
            return refuse("That file is larger than 200 MB.", 413);
        }
        const form = await req.formData();
        const file = form.get("file") as File | null;
        const original = form.get("original") as File | null;
        if ((file?.size ?? 0) + (original?.size ?? 0) > MOST) {
            return refuse("That is more than 200 MB.", 413);
        }
        const result = await findCopies(domain._id, {
            file: file?.size ? file : undefined,
            original: original?.size ? original : undefined,
            text: String(form.get("text") ?? ""),
        });
        return Response.json(result, {
            headers: { "Cache-Control": "no-store" },
        });
    } catch (e: any) {
        if (e instanceof NotReady) return refuse("The program that recognises copies does not answer just now. Please try again in a few minutes.", 503);
        error(`Could not look for a copy: ${e.message}`, { stack: e.stack });
        return refuse("Something went wrong.", 500);
    }
}
