"use client";

import { ChangeEvent, useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@courselit/components-library";
import { TOAST_TITLE_ERROR, TOAST_TITLE_SUCCESS } from "@ui-config/strings";

type FrameLink = { label: string; href: string; children?: FrameLink[] };
type Parts = {
    menu: FrameLink[];
    socials: Record<string, string>;
    footer: { name: string; links: FrameLink[] }[];
    look: { background: string; text: string; image?: string } | null;
};
type Choice = { menu: boolean; socials: boolean; footer: boolean; look: boolean };

const CHOICES: { key: keyof Choice; label: string; help: string }[] = [
    {
        key: "menu",
        label: "Menu",
        help: "The links in the header.",
    },
    {
        key: "socials",
        label: "Social links",
        help: "The icons in the footer.",
    },
    {
        key: "footer",
        label: "Footer columns",
        help: "The file's columns, followed by this site's own (those whose links all stay on this site, such as Terms and Privacy).",
    },
    {
        key: "look",
        label: "Footer colours",
        help: "Its background, words and picture, when the file has them. To go back: the page editor, footer, Own colours.",
    },
];

async function ask(body: unknown) {
    const response = await fetch("/api/menu-file", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || "Something went wrong.");
    return data;
}

function Show({ title, parts }: { title: string; parts: Parts }) {
    const line = (l: FrameLink) => (
        <>
            {l.label}{" "}
            <span className="break-all text-muted-foreground">{l.href}</span>
        </>
    );
    return (
        <div className="min-w-0 space-y-3 rounded-md border p-3 text-sm">
            <h3 className="font-semibold">{title}</h3>
            <div>
                <p className="font-medium">Menu</p>
                <ul className="ml-4 list-disc">
                    {parts.menu.map((item, i) => (
                        <li key={i}>
                            {line(item)}
                            {!!item.children?.length && (
                                <ul className="ml-4 list-[circle]">
                                    {item.children.map((child, j) => (
                                        <li key={j}>{line(child)}</li>
                                    ))}
                                </ul>
                            )}
                        </li>
                    ))}
                </ul>
            </div>
            <div>
                <p className="font-medium">Social links</p>
                <ul className="ml-4 list-disc">
                    {Object.entries(parts.socials)
                        .filter(([, href]) => href)
                        .map(([kind, href]) => (
                            <li key={kind}>{line({ label: kind, href })}</li>
                        ))}
                </ul>
            </div>
            {parts.footer.map((column, i) => (
                <div key={i}>
                    <p className="font-medium">Footer: {column.name}</p>
                    <ul className="ml-4 list-disc">
                        {column.links.map((l, j) => (
                            <li key={j}>{line(l)}</li>
                        ))}
                    </ul>
                </div>
            ))}
            <div>
                <p className="font-medium">Footer colours</p>
                {parts.look ? (
                    <p className="break-all">
                        <span
                            className="mr-2 inline-block rounded border px-2"
                            style={{ background: parts.look.background, color: parts.look.text }}
                        >
                            Words
                        </span>
                        {parts.look.background}, {parts.look.text}
                        {parts.look.image && <span className="text-muted-foreground"> {parts.look.image}</span>}
                    </p>
                ) : (
                    <p>The theme&apos;s</p>
                )}
            </div>
        </div>
    );
}

/** Another website's menu and footer, from a file it publishes, brought into this site's: they are then set once, there. */
export default function MenuFile() {
    const { toast } = useToast();
    const [address, setAddress] = useState("");
    const [frame, setFrame] = useState<unknown>(null);
    const [choice, setChoice] = useState<Choice>({
        menu: true,
        socials: true,
        footer: false,
        look: false,
    });
    const [preview, setPreview] = useState<{
        current: Parts;
        after: Parts;
    } | null>(null);
    const [busy, setBusy] = useState(false);

    const run = useCallback(
        async (work: () => Promise<void>) => {
            setBusy(true);
            try {
                await work();
            } catch (err: any) {
                toast({
                    title: TOAST_TITLE_ERROR,
                    description: err.message,
                    variant: "destructive",
                });
            } finally {
                setBusy(false);
            }
        },
        [toast],
    );

    const show = async (file: unknown, parts: Choice) => {
        const data = await ask({ action: "preview", frame: file, parts });
        setFrame(data.frame);
        setPreview({ current: data.current, after: data.after });
    };

    const chooseFile = (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        void run(async () => {
            setPreview(null);
            let parsed: unknown;
            try {
                parsed = JSON.parse(await file.text());
            } catch {
                throw new Error("That file could not be read.");
            }
            if ((parsed as any)?.kind !== "site-frame") {
                throw new Error(
                    "That is not a menu file (site-frame.json).",
                );
            }
            await show(parsed, choice);
        });
    };

    const changed =
        !!preview &&
        JSON.stringify(preview.current) !== JSON.stringify(preview.after);

    return (
        <section className="space-y-4">
            <h2 className="text-xl font-semibold">
                Menu and footer from another website
            </h2>
            <p className="text-sm text-muted-foreground">
                If you keep a website as well, set the menu once, there. It publishes a file (site-frame.json: the format is in
                apps/web/lib/menu-file.ts); type the website&apos;s address, look at what changes, then update.
            </p>
            <fieldset className="space-y-2">
                <legend className="sr-only">What to take</legend>
                {CHOICES.map((c) => (
                    <label key={c.key} className="flex gap-2 text-sm">
                        <input
                            type="checkbox"
                            className="mt-1"
                            checked={choice[c.key]}
                            disabled={busy}
                            onChange={(e) => {
                                const next = {
                                    ...choice,
                                    [c.key]: e.target.checked,
                                };
                                setChoice(next);
                                if (frame) {
                                    void run(() => show(frame, next));
                                }
                            }}
                        />
                        <span>
                            <span className="font-medium">
                                {c.label}
                            </span>
                            <span className="block text-muted-foreground">
                                {c.help}
                            </span>
                        </span>
                    </label>
                ))}
            </fieldset>
            <div className="flex flex-wrap items-center gap-3">
                <Input
                    className="min-w-[14rem] max-w-md flex-1"
                    aria-label="Address of the website, or of its menu file"
                    placeholder="https://www.example.com"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                />
                <Button
                    type="button"
                    disabled={busy || !address.trim()}
                    onClick={() =>
                        void run(async () => {
                            setPreview(null);
                            const data = await ask({ action: "read", url: address });
                            await show(data.frame, choice);
                        })
                    }
                >
                    Read it
                </Button>
                <label className="text-sm">
                    <span className="mr-2">
                        or choose the file
                    </span>
                    <input
                        type="file"
                        accept=".json,application/json"
                        disabled={busy}
                        onChange={chooseFile}
                    />
                </label>
            </div>
            {preview && (
                <div className="space-y-3" data-testid="frame-preview">
                    <div className="grid gap-3 md:grid-cols-2">
                        <Show title="Now" parts={preview.current} />
                        <Show
                            title="After updating"
                            parts={preview.after}
                        />
                    </div>
                    <Button
                        type="button"
                        disabled={busy || !changed}
                        onClick={() =>
                            void run(async () => {
                                await ask({
                                    action: "apply",
                                    frame,
                                    parts: choice,
                                });
                                await show(frame, choice);
                                toast({
                                    title: TOAST_TITLE_SUCCESS,
                                    description:
                                        "Header and footer updated.",
                                });
                            })
                        }
                    >
                        Update the header and footer
                    </Button>
                    {!changed && (
                        <p className="text-sm">
                            Nothing to change: this already matches.
                        </p>
                    )}
                </div>
            )}
        </section>
    );
}
