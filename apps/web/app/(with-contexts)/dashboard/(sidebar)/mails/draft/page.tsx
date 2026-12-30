"use client";

/**
 * /dashboard/mails/draft#<base64url of {"t": title, "m": the text as Markdown, "u": link (optional)}>: a link another program can
 * open to start an email. What is after the # is never sent to a server by the browser, only to this page. It makes a DRAFT
 * broadcast and opens it; nothing is sent until someone chooses who gets it.
 */
import { useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import DashboardContent from "@components/admin/dashboard-content";
import { AddressContext } from "@components/contexts";
import { FetchBuilder } from "@courselit/utils";

function decode(hash: string): { t: string; m: string; u?: string } | null {
    try {
        const b64 = hash.replace(/^#/, "").replace(/-/g, "+").replace(/_/g, "/");
        const json = decodeURIComponent(escape(atob(b64)));
        const data = JSON.parse(json);
        return typeof data.t === "string" && typeof data.m === "string"
            ? data
            : null;
    } catch {
        return null;
    }
}

export default function DraftPage() {
    const address = useContext(AddressContext);
    const router = useRouter();
    const [message, setMessage] = useState("Making your draft…");
    const started = useRef(false);

    useEffect(() => {
        if (started.current) return;
        started.current = true;
        const data = decode(window.location.hash);
        if (!data) {
            setMessage(
                "This link has nothing in it (signing in can drop it). Go back to where it came from and open it again.",
            );
            return;
        }
        new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload({
                query: `mutation ($title: String!, $markdown: String!, $url: String) {
                    sequence: createBroadcastFromContent(title: $title, markdown: $markdown, url: $url) { sequenceId }
                }`,
                variables: { title: data.t, markdown: data.m, url: data.u },
            })
            .setIsGraphQLEndpoint(true)
            .build()
            .exec()
            .then((r: any) => {
                if (r.sequence?.sequenceId) {
                    router.replace(
                        `/dashboard/mails/broadcast/${r.sequence.sequenceId}`,
                    );
                } else {
                    setMessage("Could not make the draft.");
                }
            })
            .catch((e: any) => setMessage(e.message));
    }, [address.backend, router]);

    return (
        <DashboardContent
            breadcrumbs={[
                { label: "Mails", href: "/dashboard/mails" },
                { label: "New draft", href: "#" },
            ]}
        >
            <p>{message}</p>
        </DashboardContent>
    );
}
