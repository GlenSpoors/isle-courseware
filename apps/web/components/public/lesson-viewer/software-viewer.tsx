"use client";

import React from "react";
import { Download, ExternalLink } from "lucide-react";
import type { SoftwareContent } from "@/lib/software";

const linkClass =
    "inline-flex items-center gap-2 rounded-md border border-black bg-white px-3 py-1.5 text-sm text-black hover:bg-neutral-200";

/** True when the address is on another site than this one. */
function isForeign(address?: string): boolean {
    try {
        if (!address || typeof window === "undefined") return false;
        return new URL(address, window.location.href).origin !== window.location.origin;
    } catch {
        return false;
    }
}

/**
 * A software part: a download, a web page in a sandbox, or a repository link,
 * with its version and version notes.
 */
export default function SoftwareViewer({
    content,
}: {
    content: Partial<SoftwareContent>;
}) {
    const mode = content?.mode ?? "file";
    const address = mode === "file" ? content?.file : content?.url;

    return (
        <div className="my-4 space-y-4" data-testid="software">
            {content?.version && (
                <p className="text-sm text-muted-foreground">
                    Version {content.version}
                </p>
            )}

            {(mode === "page" || mode === "hosted") && address && (
                <iframe
                    src={address}
                    title="Software"
                    // The page never gets this site's cookies or data: allow-same-origin is only given to a page on
                    // ANOTHER address (so a game such as a Unity WebGL build can keep its own saved data); a page
                    // on this site's own address stays fully sandboxed.
                    sandbox={`allow-scripts allow-forms allow-pointer-lock allow-popups${isForeign(address) ? " allow-same-origin" : ""}`}
                    allow="fullscreen; autoplay; gamepad; clipboard-write"
                    allowFullScreen
                    referrerPolicy="no-referrer"
                    className="h-[70vh] w-full rounded-lg border"
                />
            )}
            {(mode === "page" || mode === "hosted") && address && (
                <a
                    className={linkClass}
                    href={address}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    <ExternalLink className="h-4 w-4" />
                    Open in its own tab
                </a>
            )}
            {mode === "file" && address && (
                <a
                    className={linkClass}
                    href={address}
                    download={content?.fileName || true}
                    data-testid="software-download"
                >
                    <Download className="h-4 w-4" />
                    Download{content?.fileName ? ` ${content.fileName}` : ""}
                </a>
            )}
            {mode === "repo" && address && (
                <a
                    className={linkClass}
                    href={address}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    <ExternalLink className="h-4 w-4" />
                    View the code
                </a>
            )}
            {!address && (
                <p className="text-sm text-muted-foreground">
                    Nothing to show yet.
                </p>
            )}

            {content?.notes && (
                <section aria-label="Version notes">
                    <h3 className="mb-1 text-sm font-semibold">Version notes</h3>
                    <p className="whitespace-pre-wrap text-sm">{content.notes}</p>
                </section>
            )}
        </div>
    );
}
