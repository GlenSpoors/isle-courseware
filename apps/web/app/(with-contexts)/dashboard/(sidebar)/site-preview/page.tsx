"use client";

import { FormEvent, useState } from "react";
import DashboardContent from "@components/admin/dashboard-content";
import DevicePreview from "@components/admin/device-preview";
import { UIConstants } from "@courselit/common-models";

const { permissions } = UIConstants;

const QUICK_PATHS = [
    { label: "Home", path: "/" },
    { label: "Products", path: "/products" },
    { label: "Blog", path: "/blog" },
    { label: "My content", path: "/dashboard/my-content/products" },
];

/** Only addresses on this site: a path such as /products, never another website. */
const cleanPath = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
        return `/${trimmed.replace(/^\/+/, "")}`;
    }
    return trimmed;
};

/**
 * Preview the whole site at desktop, tablet or phone size. Pick a page, or type a
 * path. You see it as you are signed in now; to see it as a visitor who is signed
 * out, open the site in a private window.
 */
export default function SitePreviewPage() {
    const [path, setPath] = useState("/");
    const [draft, setDraft] = useState("/");

    const go = (next: string) => {
        const value = cleanPath(next);
        setPath(value);
        setDraft(value);
    };

    return (
        <DashboardContent
            breadcrumbs={[
                { label: "Pages", href: "/dashboard/pages" },
                { label: "Preview site", href: "#" },
            ]}
            permissions={[permissions.manageSite]}
        >
            <div className="space-y-4">
                <h1 className="text-4xl font-semibold">Preview site</h1>
                <div className="flex flex-wrap items-center gap-2">
                    {QUICK_PATHS.map((item) => (
                        <button
                            key={item.path}
                            type="button"
                            aria-pressed={path === item.path}
                            onClick={() => go(item.path)}
                            className={`rounded-md border border-black px-3 py-1 text-sm ${path === item.path ? "bg-black text-white" : "bg-white text-black hover:bg-neutral-200"}`}
                        >
                            {item.label}
                        </button>
                    ))}
                    <form
                        className="flex items-center gap-1"
                        onSubmit={(event: FormEvent) => {
                            event.preventDefault();
                            go(draft);
                        }}
                    >
                        <input
                            aria-label="Page address"
                            value={draft}
                            onChange={(event) => setDraft(event.target.value)}
                            placeholder="/about"
                            className="h-8 w-48 rounded border border-black px-2 text-sm"
                        />
                        <button
                            type="submit"
                            className="h-8 rounded border border-black bg-white px-3 text-sm text-black hover:bg-neutral-200"
                        >
                            Show
                        </button>
                    </form>
                </div>
                <DevicePreview
                    key={path}
                    label="Your site"
                    saved
                    url={path}
                    height="75vh"
                    note="You see the site as you are signed in now. For the signed-out visitor view, open the site in a private window. Links inside the preview work, but this box does not follow them."
                />
            </div>
        </DashboardContent>
    );
}
