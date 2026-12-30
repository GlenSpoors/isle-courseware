import { newChallenge } from "@/lib/spam-guard";

/** A proof-of-work challenge for the spam guard (lib/spam-guard.ts). Public: the website's contact form asks for one. */
export async function GET() {
    return Response.json(newChallenge(), {
        headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" },
    });
}
