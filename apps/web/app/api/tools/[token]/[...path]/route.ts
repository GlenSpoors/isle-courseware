import { NextRequest } from "next/server";
import ToolFileModel from "@models/ToolFile";
import LessonModel from "@models/Lesson";
import { cleanPath, readToolToken, toolTokenUser } from "@/lib/hosted-tool";
import { fromHeaders, recordAccess } from "@/lib/access-records";

/**
 * GET /api/tools/<token>/<path>: a file of a hosted HTML tool. The signed, expiring token stands
 * in for a login (it is only handed out when someone who may use the lesson opens it). Every file
 * carries a `sandbox` Content-Security-Policy, so the tool runs with no access to this site's
 * cookies or pages, plus no-sniff and no referrer.
 */
export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ token: string; path: string[] }> },
) {
    const { token, path } = await params;
    const toolId = readToolToken(token);
    const clean = cleanPath((path ?? []).join("/"));
    if (!toolId || !clean) {
        return new Response("This link has expired. Reload the page it was on.", {
            status: 403,
        });
    }
    const file: any = await ToolFileModel.findOne({
        toolId,
        path: clean,
    }).lean();
    if (!file) {
        return new Response("Not found", { status: 404 });
    }
    // Opening the tool's page (not each picture and script it loads) goes in the access records.
    const userId = toolTokenUser(token);
    if (userId && String(file.contentType).startsWith("text/html")) {
        const lesson: any = await (LessonModel as any)
            .findOne({
                domain: file.domain,
                $or: [
                    { "content.toolId": toolId },
                    { "content.versions.toolId": toolId },
                ],
            })
            .select("courseId lessonId")
            .lean();
        await recordAccess({
            ...fromHeaders(req.headers),
            domain: file.domain,
            userId,
            kind: "tool",
            courseId: lesson?.courseId,
            lessonId: lesson?.lessonId,
            file: clean,
        });
    }
    return new Response(new Uint8Array(file.data.buffer ?? file.data), {
        status: 200,
        headers: {
            "Content-Type": file.contentType,
            "Content-Security-Policy":
                "sandbox allow-scripts allow-forms allow-popups allow-pointer-lock allow-modals; frame-ancestors 'self'",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer",
            "Cache-Control": "private, max-age=300",
        },
    });
}
