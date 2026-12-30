import { getEmailFrom } from "@courselit/utils";
import { addMailJob } from "@/services/queue";
import { brandedEmail, emailButton, escapeHtml } from "@/lib/email-brand";
import { error } from "@/services/logger";

const titleOf = (domain: any) => domain?.settings?.title || domain?.name || "";
/** Where the owner reads mail about the site. */
export const ownerAddress = (domain: any): string => domain?.settings?.businessEmail || domain?.email || "";

/** A short plain email about someone's account. `lines` are plain words (made safe here). Never throws. */
export async function accountMail({ domain, to, subject, lines, link }: { domain: any; to: string; subject: string; lines: string[]; link?: { url: string; text: string } }) {
    if (!to) return;
    try {
        await addMailJob({
            to: [to],
            subject,
            body: brandedEmail({
                siteTitle: titleOf(domain),
                bodyHtml:
                    lines.map((l) => `<p style="margin:0 0 12px;white-space:pre-line">${escapeHtml(l)}</p>`).join("") +
                    (link ? emailButton(link.url, link.text) : ""),
            }),
            from: getEmailFrom({ name: titleOf(domain), email: process.env.EMAIL_FROM || "" }),
        });
    } catch (e: any) {
        error(`Could not send an email about an account: ${e.message}`, { subject });
    }
}

/** Something about how someone signs in was changed: they hear of it, in case it was not them. */
export const signInChanged = (domain: any, user: { email: string; name?: string }, what: string, address: string) =>
    accountMail({
        domain,
        to: user.email,
        subject: `${what} (${titleOf(domain)})`,
        lines: [
            `Hello${user.name ? " " + user.name : ""},`,
            `${what} on your ${titleOf(domain)} account just now.`,
            `If this was you, there is nothing to do. If it was not, sign in with an emailed code, set a new password on your profile page (that signs out every other device), and write to us${ownerAddress(domain) ? " at " + ownerAddress(domain) : ""}.`,
        ],
        link: address ? { url: `${address}/dashboard/profile`, text: "Open my profile" } : undefined,
    });

/** This site's address, as the visitor's browser has it. */
export const addressOf = (headers?: Headers | null) => {
    const host = headers?.get("host");
    return host ? `${headers?.get("x-forwarded-proto") || "http"}://${host}` : "";
};

/** A page of another site cannot send changes on a person's behalf. */
export const sameSite = (headers: Headers) => {
    try {
        return new URL(headers.get("origin") || "").host === headers.get("host");
    } catch {
        return false;
    }
};
