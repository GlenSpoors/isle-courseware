/**
 * Recorded acceptance of the Terms. The words are the site's own Terms page (/p/terms): their fingerprint is the
 * version, every version is kept, and a change to the words asks people again. The Privacy page's version is noted
 * with each acceptance.
 */
import mongoose from "mongoose";
import { sha256 } from "@courselit/common-logic";
import PageModel from "@/models/Page";
import TermsVersionModel from "@/models/TermsVersion";
import TermsAcceptanceModel from "@/models/TermsAcceptance";
import { getProtection } from "@/lib/protection";
import { visitorAddress } from "@/lib/throttle";
import constants from "@/config/constants";

export const TICK_FIRST =
    "Please tick the box to accept the terms before continuing.";

const TEXT_KEYS = [
    "title",
    "subtitle",
    "heading",
    "description",
    "text",
    "caption",
];

/** The words of a rich-text document, one block per line, with where each link goes. */
function documentText(node: any): string {
    if (!node) return "";
    if (node.type === "text") {
        const link = node.marks?.find((m: any) => m.type === "link");
        return (
            (node.text || "") +
            (link?.attrs?.href ? ` (${link.attrs.href})` : "")
        );
    }
    if (node.type === "hardBreak") return "\n";
    const children: any[] = node.content ?? [];
    // Text pieces run on; blocks go on lines of their own.
    const inline = children.every(
        (c) => c.type === "text" || c.type === "hardBreak",
    );
    return children
        .map(documentText)
        .filter((t) => inline || t)
        .join(inline ? "" : "\n");
}

function wordsIn(value: any, wanted: boolean): string[] {
    if (typeof value === "string") {
        return wanted && value.trim() ? [value.trim()] : [];
    }
    if (Array.isArray(value)) return value.flatMap((v) => wordsIn(v, false));
    if (!value || typeof value !== "object") return [];
    if (value.type === "doc") {
        const text = documentText(value).trim();
        return text ? [text] : [];
    }
    return Object.entries(value).flatMap(([key, v]) =>
        wordsIn(v, TEXT_KEYS.includes(key)),
    );
}

/** What a page says, without its header and footer. Changes of looks (spacing, widths) don't change it. */
export function pageText(layout: any[] | undefined | null): string {
    return (layout ?? [])
        .filter((w) => w && !["header", "footer"].includes(w.name))
        .flatMap((w) => wordsIn(w.settings, false))
        .join("\n");
}

export interface PageVersion {
    versionId: string;
    text: string;
}

/** The page's wording now, kept if it has not been seen before. Null if there is no page or it says nothing. */
export async function currentVersion(
    domain: mongoose.Types.ObjectId,
    kind: "terms" | "privacy",
): Promise<PageVersion | null> {
    const page: any = await (PageModel as any)
        .findOne({ domain, pageId: kind })
        .select("layout")
        .lean();
    const text = pageText(page?.layout);
    if (!text) return null;
    const versionId = sha256(text);
    await TermsVersionModel.updateOne(
        { domain, kind, versionId },
        { $setOnInsert: { text, firstSeenAt: new Date() } },
        { upsert: true },
    );
    return { versionId, text };
}

export interface TermsState {
    // Acceptance is asked for (switched on, and there is a Terms page with words on it).
    on: boolean;
    wording: string;
    version: string;
    privacyVersion: string;
    // This person has still to accept the current version when they sign in.
    required: boolean;
    // They accepted an earlier version.
    changed: boolean;
}

const OFF: TermsState = {
    on: false,
    wording: "",
    version: "",
    privacyVersion: "",
    required: false,
    changed: false,
};

export async function termsState(
    domain: mongoose.Types.ObjectId,
    user?: any,
): Promise<TermsState> {
    const settings = await getProtection(domain);
    if (!settings.askTerms) return OFF;
    const terms = await currentVersion(domain, "terms");
    if (!terms) return OFF;
    const privacy = await currentVersion(domain, "privacy");
    const state: TermsState = {
        on: true,
        wording: settings.tickWording,
        version: terms.versionId,
        privacyVersion: privacy?.versionId ?? "",
        required: false,
        changed: false,
    };
    // The people who run the site are not asked to accept their own terms when they sign in.
    if (
        user &&
        !user.permissions?.includes(constants.permissions.manageSettings)
    ) {
        const latest: any = await TermsAcceptanceModel.findOne({
            domain,
            userId: user.userId,
        })
            .sort({ at: -1 })
            .lean();
        state.required = latest?.termsVersion !== terms.versionId;
        state.changed = state.required && !!latest;
    }
    return state;
}

export async function recordAcceptance({
    domain,
    user,
    state,
    context,
    item,
    headers,
}: {
    domain: mongoose.Types.ObjectId;
    user: any;
    state: TermsState;
    context: "sign-in" | "checkout";
    item?: string;
    headers: Headers;
}) {
    await TermsAcceptanceModel.create({
        domain,
        userId: user.userId,
        email: user.email,
        context,
        termsVersion: state.version,
        privacyVersion: state.privacyVersion,
        wording: state.wording,
        item: (item ?? "").slice(0, 500),
        ip: visitorAddress(headers),
        userAgent: (headers.get("user-agent") ?? "").slice(0, 400),
        at: new Date(),
    });
}

/**
 * At checkout the box is ticked every time. `accepted` is the version the buyer ticked: it must be the current one.
 * Returns why the payment cannot start, or null (and records the acceptance).
 */
export async function acceptAtCheckout({
    domain,
    user,
    accepted,
    item,
    headers,
}: {
    domain: mongoose.Types.ObjectId;
    user: any;
    accepted: unknown;
    item: string;
    headers: Headers;
}): Promise<string | null> {
    const state = await termsState(domain);
    if (!state.on) return null;
    if (accepted !== state.version) return TICK_FIRST;
    await recordAcceptance({
        domain,
        user,
        state,
        context: "checkout",
        item,
        headers,
    });
    return null;
}
