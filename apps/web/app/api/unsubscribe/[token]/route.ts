import { NextRequest } from "next/server";
import { responses } from "@/config/strings";
import User from "@models/User";
import DomainModel, { Domain } from "@models/Domain";
import { recordActivity } from "@/lib/record-activity";
import { Constants } from "@courselit/common-models";

async function unsubscribe(
    req: NextRequest,
    { params }: { params: Promise<{ token: string }> },
) {
    const domain = await DomainModel.findOne<Domain>({
        name: req.headers.get("domain"),
    });
    if (!domain) {
        return Response.json({ message: "Domain not found" }, { status: 404 });
    }

    const token = (await params).token;

    // ?reminders=1 turns off only the reminder emails (live sessions, due dates), not newsletters.
    if (new URL(req.url).searchParams.get("reminders") === "1") {
        await User.updateOne(
            { domain: domain._id, unsubscribeToken: token },
            { $set: { remindersOff: true } },
        );
        return new Response(
            `<!doctype html><meta charset="utf-8"><title>Reminders turned off</title><body style="font-family:sans-serif;max-width:480px;margin:60px auto;padding:0 16px"><h1 style="font-size:22px">Reminders turned off</h1><p>You will not get reminder emails about live sessions and due dates any more. You can still see them in your calendar.</p></body>`,
            { headers: { "Content-Type": "text/html; charset=utf-8" } },
        );
    }

    const user = await User.findOne({
        domain: domain._id,
        unsubscribeToken: token,
        subscribedToUpdates: true,
    });

    if (!user) {
        return Response.json({ message: responses.unsubscribe_success });
    }

    await user.updateOne({ subscribedToUpdates: false });

    await recordActivity({
        domain: domain._id,
        userId: user.userId,
        type: Constants.ActivityType.NEWSLETTER_UNSUBSCRIBED,
        entityId: user.userId,
    });

    return Response.json({ message: responses.unsubscribe_success });
}

export async function GET(
    req: NextRequest,
    context: { params: Promise<{ token: string }> },
) {
    return unsubscribe(req, context);
}

export async function POST(
    req: NextRequest,
    context: { params: Promise<{ token: string }> },
) {
    return unsubscribe(req, context);
}
