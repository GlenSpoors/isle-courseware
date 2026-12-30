import { createTransport } from "nodemailer";
import { logInfo } from "./observability/logs";

const host = process.env.EMAIL_HOST || "";
const port = +(process.env.EMAIL_PORT || 587);

const transporter = createTransport({
    host,
    port,
    secure: port === 465,
    // Never the password or a sign-in code without encryption, even if someone in between takes the offer of it away.
    // Only the mail catcher used for testing has none.
    requireTLS: !["mailpit", "localhost"].includes(host),
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
    },
});

export async function sendMail({
    from,
    to,
    subject,
    html,
    headers,
}: {
    from: string;
    to: string;
    subject: string;
    html: string;
    headers?: Record<string, string>;
}) {
    const transportMode =
        process.env.NODE_ENV === "production" ? "smtp" : "console";

    if (process.env.NODE_ENV === "production") {
        await transporter.sendMail({ from, to, subject, html, headers });
    } else {
        // eslint-disable-next-line no-console
        console.log("Mail sent", from, to, subject, html, headers, new Date());
    }

    logInfo("Mail sent", {
        source: "mail.send",
        queue_name: "mail",
        transport_mode: transportMode,
        to,
        subject,
    });
}
