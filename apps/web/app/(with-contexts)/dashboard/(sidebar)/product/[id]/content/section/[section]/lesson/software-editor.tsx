"use client";

import { DATE_LOCALE } from "@courselit/utils";
import { useContext, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { AddressContext } from "@components/contexts";
import { useMediaLit, useToast } from "@courselit/components-library";
import { TOAST_TITLE_ERROR } from "@ui-config/strings";
import type { SoftwareContent } from "@/lib/software";

interface SoftwareEditorProps {
    content?: Partial<SoftwareContent>;
    onChange: (content: SoftwareContent) => void;
}

const MODES: { value: SoftwareContent["mode"]; label: string; help: string }[] =
    [
        {
            value: "file",
            label: "Download",
            help: "Members download a file you upload (an installer, a zip). It is kept private: only people who own the product can get it.",
        },
        {
            value: "hosted",
            label: "Upload a web page",
            help: "Upload one .html file or a .zip of a small web page or tool (a calculator, character creator, mini-game). It runs here in a sandbox: it cannot reach logins, accounts or the rest of this site. Only people who can open this item can open it. Uploading again keeps the older version so you can bring it back.",
        },
        {
            value: "page",
            label: "Web page",
            help: "A page (for example a web game) runs here in a sandbox. It cannot reach the rest of this site.",
        },
        {
            value: "repo",
            label: "Repository link",
            help: "A link to the code on GitHub, GitLab or similar.",
        },
    ];

/**
 * Edit a software part: how it is delivered, its version and version notes.
 */
export function SoftwareEditor({ content, onChange }: SoftwareEditorProps) {
    const address = useContext(AddressContext);
    const { toast } = useToast();
    const [value, setValue] = useState<SoftwareContent>({
        mode: "file",
        ...(content ?? {}),
    } as SoftwareContent);
    const [busy, setBusy] = useState("");
    const input = useRef<HTMLInputElement | null>(null);
    const upload = useMediaLit({
        signatureEndpoint: `${address.backend}/api/media/presigned`,
        access: "private",
    });

    const update = (changes: Partial<SoftwareContent>) => {
        const next = { ...value, ...changes };
        setValue(next);
        onChange(next);
    };

    const addFile = async (file: File) => {
        setBusy(`Uploading ${file.name}…`);
        try {
            const media = await upload.uploadFile(file, { caption: file.name });
            update({
                mediaId: media.mediaId,
                file: undefined,
                access: "private",
                fileName: file.name,
                sealed: false,
            });
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: `${file.name}: ${err.message}`,
                variant: "destructive",
            });
        }
        setBusy("");
    };

    const toolInput = useRef<HTMLInputElement | null>(null);

    // A web page or tool kept here: one .html file or a .zip. It is stored by the server, which
    // checks the files; the lesson then remembers which upload is in use.
    const addTool = async (file: File) => {
        setBusy(`Uploading ${file.name}…`);
        try {
            const body = new FormData();
            body.append("file", file);
            const response = await fetch(
                `${address.backend}/api/tools/upload`,
                {
                    method: "POST",
                    body,
                },
            );
            const result = await response.json();
            if (!response.ok)
                throw new Error(result.message || "Upload failed");
            update({
                toolId: result.toolId,
                entry: result.entry,
                fileCount: result.fileCount,
                // Shown straight away; the server records it as a version on Save.
                versions: [
                    ...(value.versions ?? []),
                    {
                        toolId: result.toolId,
                        entry: result.entry,
                        fileCount: result.fileCount,
                        version: value.version,
                        at: new Date().toISOString(),
                    },
                ],
            });
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: `${file.name}: ${err.message}`,
                variant: "destructive",
            });
        }
        setBusy("");
    };

    const mode = MODES.find((item) => item.value === value.mode) ?? MODES[0];

    return (
        <div className="space-y-4" data-testid="software-editor">
            <div className="flex flex-wrap gap-2" role="radiogroup">
                {MODES.map((item) => (
                    <Button
                        key={item.value}
                        type="button"
                        role="radio"
                        aria-checked={value.mode === item.value}
                        variant="outline"
                        className={
                            value.mode === item.value
                                ? "border-black bg-black text-white hover:bg-black hover:text-white"
                                : "border-black bg-white text-black hover:bg-neutral-200 hover:text-black"
                        }
                        onClick={() => update({ mode: item.value })}
                    >
                        {item.label}
                    </Button>
                ))}
            </div>
            <p className="text-sm text-muted-foreground">{mode.help}</p>

            {value.mode === "file" ? (
                <div className="space-y-2">
                    <Button
                        type="button"
                        variant="outline"
                        className="border-black bg-white text-black hover:bg-neutral-200 hover:text-black"
                        onClick={() => input.current?.click()}
                        disabled={!!busy}
                    >
                        <Upload className="mr-2 h-4 w-4" />
                        {value.mediaId ? "Replace file" : "Choose file"}
                    </Button>
                    <input
                        ref={input}
                        type="file"
                        className="hidden"
                        onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (file) void addFile(file);
                            event.target.value = "";
                        }}
                    />
                    {busy && <p className="text-sm font-medium">{busy}</p>}
                    {value.mediaId && !busy && (
                        <p className="text-sm" data-testid="software-file-name">
                            {value.fileName || "File uploaded"}
                        </p>
                    )}
                </div>
            ) : value.mode === "hosted" ? (
                <div className="space-y-2" data-testid="hosted-editor">
                    <Button
                        type="button"
                        variant="outline"
                        className="border-black bg-white text-black hover:bg-neutral-200 hover:text-black"
                        onClick={() => toolInput.current?.click()}
                        disabled={!!busy}
                    >
                        <Upload className="mr-2 h-4 w-4" />
                        {value.toolId
                            ? "Upload a new version"
                            : "Choose .html or .zip"}
                    </Button>
                    <input
                        ref={toolInput}
                        type="file"
                        accept=".html,.htm,.zip"
                        className="hidden"
                        onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (file) void addTool(file);
                            event.target.value = "";
                        }}
                    />
                    {busy && <p className="text-sm font-medium">{busy}</p>}
                    {value.toolId && !busy && (
                        <p className="text-sm" data-testid="hosted-current">
                            In use: <b>{value.entry}</b>
                            {value.fileCount
                                ? ` (${value.fileCount} file${value.fileCount === 1 ? "" : "s"})`
                                : ""}
                            . Press Save to publish the change.
                        </p>
                    )}
                    {(value.versions ?? []).length > 1 && (
                        <div>
                            <p className="text-sm font-medium">
                                Earlier versions
                            </p>
                            <ul className="text-sm">
                                {[...(value.versions ?? [])]
                                    .reverse()
                                    .map((v) => (
                                        <li
                                            key={v.toolId}
                                            className="flex items-center gap-2 py-1"
                                        >
                                            <span>
                                                {v.version ||
                                                    "(no version label)"}{" "}
                                                ·{" "}
                                                {new Date(v.at).toLocaleString(
                                                    DATE_LOCALE,
                                                )}
                                                {v.toolId === value.toolId
                                                    ? " · in use"
                                                    : ""}
                                            </span>
                                            {v.toolId !== value.toolId && (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    className="border-black bg-white text-black hover:bg-neutral-200 hover:text-black"
                                                    onClick={() =>
                                                        update({
                                                            toolId: v.toolId,
                                                            entry: v.entry,
                                                            fileCount:
                                                                v.fileCount,
                                                            version:
                                                                v.version ?? "",
                                                        })
                                                    }
                                                >
                                                    Use this one
                                                </Button>
                                            )}
                                        </li>
                                    ))}
                            </ul>
                        </div>
                    )}
                </div>
            ) : (
                <div className="space-y-1">
                    <Label htmlFor="software-url">
                        {value.mode === "page"
                            ? "Address of the page"
                            : "Address of the repository"}
                    </Label>
                    <Input
                        id="software-url"
                        type="url"
                        placeholder="https://"
                        value={value.url ?? ""}
                        onChange={(event) =>
                            update({ url: event.target.value })
                        }
                    />
                </div>
            )}

            <div className="space-y-1">
                <Label htmlFor="software-version">Version</Label>
                <Input
                    id="software-version"
                    placeholder="1.0.0"
                    value={value.version ?? ""}
                    onChange={(event) =>
                        update({ version: event.target.value })
                    }
                />
            </div>
            <div className="space-y-1">
                <Label htmlFor="software-notes">Version notes</Label>
                <Textarea
                    id="software-notes"
                    rows={5}
                    placeholder="What changed in this version"
                    value={value.notes ?? ""}
                    onChange={(event) => update({ notes: event.target.value })}
                />
            </div>
        </div>
    );
}
