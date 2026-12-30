import { NextRequest } from "next/server";
import { responses } from "@/config/strings";
import { UIConstants as constants } from "@courselit/common-models";
import { checkPermission } from "@courselit/utils";
import User from "@models/User";
import DomainModel, { Domain } from "@models/Domain";
import { auth } from "@/auth";
import { getAudio, QUALITIES, SAMPLE_RATES, setAudio } from "@/lib/audio-settings";

/**
 * The owner's MP3 choices for WAV uploads (Files page).
 *   GET  /api/media/audio-settings → { convertWav, quality, sampleRate, qualities, sampleRates }
 *   POST /api/media/audio-settings {convertWav, quality, sampleRate} → the saved choices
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

export async function GET(req: NextRequest) {
    const r = await who(req);
    if (r.error) return r.error;
    return Response.json({ ...(await getAudio(r.domain!._id as any)), qualities: QUALITIES, sampleRates: SAMPLE_RATES });
}

export async function POST(req: NextRequest) {
    const r = await who(req);
    if (r.error) return r.error;
    const body = await req.json().catch(() => ({}));
    return Response.json(await setAudio(r.domain!._id as any, body));
}
