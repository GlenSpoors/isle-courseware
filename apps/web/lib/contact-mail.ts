import { addMailJob } from "@/services/queue";
import { brandedEmail, escapeHtml } from "@/lib/email-brand";
import { getEmailFrom } from "@courselit/utils";

export type ContactMessage = { name: string; email: string; message: string; page?: string };

/** Emails a website contact message to the business address, Reply-To the sender (app/api/contact; released held forms). */
export async function sendContactMail(domain: any, m: ContactMessage) {
    const to = domain?.settings?.businessEmail || domain?.email;
    if (!to) return false;
    const site = domain.settings?.title || domain.name;
    await addMailJob({
        to: [to],
        subject: `Website message from ${m.name}`,
        headers: { "Reply-To": m.email },
        body: brandedEmail({
            siteTitle: site,
            bodyHtml: `<p style="margin:0 0 10px"><strong>${escapeHtml(m.name)}</strong> (${escapeHtml(m.email)}) wrote through the contact form${m.page ? ` on “${escapeHtml(m.page)}”` : ""}:</p><p style="margin:0 0 10px;white-space:pre-wrap">${escapeHtml(m.message).replace(/\n/g, "<br>")}</p><p style="margin:0;color:#6c645a">Reply to this email to answer them.</p>`,
        }),
        from: getEmailFrom({ name: site, email: process.env.EMAIL_FROM || "" }),
    });
    return true;
}
