"use client";

import { DATE_LOCALE } from "@courselit/utils";
import { useState } from "react";
import { useToast } from "@courselit/components-library";
import { Button } from "@/components/ui/button";
import { TOAST_TITLE_ERROR } from "@ui-config/strings";

type Match = {
    code: string;
    how: string[];
    copy: {
        userId: string;
        email: string;
        name: string;
        item: string;
        file: string;
        orderNo: string;
        at: string;
        lastAt?: string;
    } | null;
};

const when = (value: string) => new Date(value).toLocaleString(DATE_LOCALE);

/** Give it a file, a picture of a page or copied words, and it says whose copy they came from. */
export default function FindCopy() {
    const { toast } = useToast();
    const [file, setFile] = useState<File | null>(null);
    const [original, setOriginal] = useState<File | null>(null);
    const [text, setText] = useState("");
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<{
        matches: Match[];
        notes: string[];
    } | null>(null);

    const look = async () => {
        setBusy(true);
        setResult(null);
        try {
            const form = new FormData();
            if (file) form.set("file", file);
            if (file && original) form.set("original", original);
            form.set("text", text);
            const response = await fetch("/api/copy-find", {
                method: "POST",
                body: form,
            });
            const data = await response.json().catch(() => null);
            if (!response.ok || !data) {
                throw new Error(data?.message || "It could not be looked at.");
            }
            setResult(data);
        } catch (e: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: e.message,
                variant: "destructive",
            });
        }
        setBusy(false);
    };

    return (
        <section className="max-w-2xl space-y-3" data-testid="find-copy">
            <h2 className="text-xl font-semibold">Find whose copy it is</h2>
            <p className="text-sm text-muted-foreground">
                A PDF, e-book, picture, sound or video you found, a picture of one whole page (crop it
                to the page&apos;s edges), words copied from an e-book or a
                written page, or the code itself. A busy page, such as a painting, may need the same
                page from your own unmarked file too. What you give is looked at
                and not kept.
            </p>
            {/* Not part of the settings: leaving the page loses nothing. */}
            <form
                data-no-guard
                className="space-y-2"
                onSubmit={(e) => {
                    e.preventDefault();
                    void look();
                }}
            >
                <label className="flex flex-col gap-1 text-sm">
                    A file or picture
                    <input
                        type="file"
                        accept=".pdf,.epub,.zip,.txt,.htm,.html,image/*,audio/*,video/*"
                        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                    />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                    For a picture that is not recognised: the same page of your
                    unmarked file, as a picture of the whole page
                    <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => setOriginal(e.target.files?.[0] ?? null)}
                    />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                    Or words copied from it, or a code
                    <textarea
                        rows={3}
                        className="rounded border border-black bg-white p-1.5 text-black dark:border-white dark:bg-black dark:text-white"
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                    />
                </label>
                <Button type="submit" disabled={busy || (!file && !text.trim())}>
                    {busy ? "Looking..." : "Find the copy"}
                </Button>
            </form>
            {result && (
                <div role="status" data-testid="find-copy-result" className="space-y-2 text-sm">
                    {result.notes.map((note) => (
                        <p key={note} className="font-medium">
                            {note}
                        </p>
                    ))}
                    {result.matches.length === 0 && (
                        <p className="font-medium">
                            No copy was recognised. That does not show it
                            did not come from here.
                        </p>
                    )}
                    {result.matches.map((m) => (
                        <div key={m.code} className="rounded border border-black p-3 dark:border-white">
                            <p className="font-semibold">Copy {m.code}</p>
                            {m.copy ? (
                                <>
                                    <p>
                                        <a className="underline" href={`/dashboard/users/${m.copy.userId}`}>
                                            {m.copy.name ? `${m.copy.name}, ${m.copy.email}` : m.copy.email}
                                        </a>
                                        {m.copy.orderNo ? `, order ${m.copy.orderNo}` : ", free"}
                                    </p>
                                    <p>
                                        {m.copy.item} ({m.copy.file || "written page"})
                                    </p>
                                    <p className="text-muted-foreground">
                                        First given {when(m.copy.at)}
                                        {m.copy.lastAt ? `, last ${when(m.copy.lastAt)}` : ""}
                                    </p>
                                </>
                            ) : (
                                <p>This number is not in the register.</p>
                            )}
                            <p className="text-muted-foreground">Found in: {m.how.join(", ")}.</p>
                        </div>
                    ))}
                    {result.matches.length > 0 && (
                        <p className="text-muted-foreground">
                            This shows which account was given the copy, not who
                            passed it on.
                        </p>
                    )}
                </div>
            )}
        </section>
    );
}
