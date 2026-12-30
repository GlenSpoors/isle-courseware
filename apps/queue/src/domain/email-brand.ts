/**
 * The look shared by every email Isle Courseware sends: a dark band
 * with the site's name, a quiet grey page, a blue button. Colours can be changed with EMAIL_BRAND_BAND,
 * EMAIL_BRAND_ACCENT and EMAIL_BRAND_PAGE. (apps/queue has its own copy of this in
 * src/domain/email-brand.ts: keep them the same.)
 */
export const escapeHtml = (value: string) =>
    String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

export function brandedEmail({
    siteTitle,
    bodyHtml,
    siteUrl,
}: {
    siteTitle: string;
    /** Already-safe HTML for the middle of the email. */
    bodyHtml: string;
    siteUrl?: string;
}) {
    const band = process.env.EMAIL_BRAND_BAND || "#1f2937";
    const accent = process.env.EMAIL_BRAND_ACCENT || "#2563eb";
    const pageBg = process.env.EMAIL_BRAND_PAGE || "#f2f2f2";
    const title = escapeHtml(siteTitle || "This site");
    return `<!doctype html><html><body style="margin:0;padding:0;background:${pageBg}">
<div style="font-family:Montserrat,Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1f1f1f;max-width:600px;margin:0 auto">
<div style="background:${band};color:#ffffff;padding:16px 20px;font-size:18px;font-weight:bold">${title}</div>
<div style="background:#ffffff;padding:20px">${bodyHtml}</div>
<div style="padding:12px 20px;font-size:12px;color:#6c645a">${siteUrl ? `<a href="${escapeHtml(siteUrl)}" style="color:#6c645a">${escapeHtml(siteUrl.replace(/^https?:\/\//, ""))}</a>` : title}</div>
</div></body></html>`;
}

/** A button-styled link in the brand's accent colour. */
export function emailButton(link: string, text: string) {
    const accent = process.env.EMAIL_BRAND_ACCENT || "#2563eb";
    return `<p style="margin:16px 0"><a href="${escapeHtml(link)}" style="background:${accent};color:#ffffff;padding:9px 16px;text-decoration:none;border-radius:4px;display:inline-block">${escapeHtml(text)}</a></p>`;
}
