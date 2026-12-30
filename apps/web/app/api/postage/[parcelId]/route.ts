import { NextRequest } from "next/server";
import DomainModel from "@models/Domain";
import { escapeHtml } from "@/lib/email-brand";
import { extraPostageCheckout, parcelForToken } from "@/lib/parcels";
import { error } from "@/services/logger";

const page = (title: string, text: string, status = 200) =>
    new Response(
        `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title><body style="font-family:system-ui,sans-serif;max-width:480px;margin:60px auto;padding:0 16px;line-height:1.5"><h1 style="font-size:22px">${escapeHtml(title)}</h1><p>${escapeHtml(text)}</p></body>`,
        { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } },
    );

/**
 * The link in an "extra postage" email: opens a fresh Stripe checkout for the amount asked (a checkout only lasts a
 * day, the link lasts until it is paid or the owner withdraws it). ?done=1 is where Stripe sends the buyer back.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ parcelId: string }> }) {
    const domain: any = await (DomainModel as any).findOne({ name: req.headers.get("domain") });
    if (!domain) return page("Not found", "This link is not for this site.", 404);
    const u = new URL(req.url);
    const parcel: any = await parcelForToken(domain._id, (await params).parcelId, u.searchParams.get("token") || "");
    if (!parcel) return page("Link not found", "This payment link is not valid. Reply to the email it came in and we will help.", 404);
    const status = parcel.extra?.status;
    if (status === "paid") return page("Paid, thank you", "The extra postage is paid. We will email you when your order is on its way.");
    if (u.searchParams.get("done") === "1") return page("Thank you", "Your payment is being recorded. We will email you when your order is on its way.");
    if (status !== "asked") return page("Nothing to pay", "There is nothing to pay on this link any more. Reply to the email it came in if you have a question.");
    const proto = req.headers.get("x-forwarded-proto") || "http";
    try {
        const url = await extraPostageCheckout(domain, parcel, `${proto}://${req.headers.get("x-forwarded-host") || req.headers.get("host")}`);
        return Response.redirect(url, 303);
    } catch (e: any) {
        error(`Could not start an extra postage payment: ${e.message}`, { parcelId: parcel.parcelId });
        return page("Payment not available", "The payment page could not be opened just now. Please try again later, or reply to the email it came in.", 503);
    }
}
