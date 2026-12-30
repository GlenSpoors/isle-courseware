"use client";

import { useState } from "react";
import { Eye, EyeOff, Monitor, RefreshCw, Smartphone, Tablet } from "lucide-react";
import { Label } from "@/components/ui/label";

const DEVICES = [
    { key: "desktop", label: "Desktop", width: "100%", icon: Monitor },
    { key: "tablet", label: "Tablet", width: "768px", icon: Tablet },
    { key: "mobile", label: "Phone", width: "390px", icon: Smartphone },
] as const;

/**
 * Shows a page as visitors see it, at desktop, tablet or phone width. It shows the
 * saved version of the page: save, then press refresh.
 */
export default function DevicePreview({
    url,
    saved,
    note = "Shows the saved version. Save your changes, then press refresh.",
    height = "70vh",
    label = "Preview",
    startClosed = false,
}: {
    url: string;
    // False until the thing being edited has been saved once.
    saved: boolean;
    note?: string | null;
    height?: string;
    label?: string;
    // Only a "Show preview" button until it is asked for (and a way to put it away again).
    startClosed?: boolean;
}) {
    const [device, setDevice] =
        useState<(typeof DEVICES)[number]["key"]>("desktop");
    const [version, setVersion] = useState(0);
    const current = DEVICES.find((item) => item.key === device) ?? DEVICES[0];
    const [open, setOpen] = useState(!startClosed);

    if (!open) {
        return (
            <div data-testid="device-preview">
                <button
                    type="button"
                    onClick={() => setOpen(true)}
                    className="flex h-8 items-center gap-1 rounded border border-black bg-white px-2 text-xs text-black hover:bg-neutral-200"
                >
                    <Eye className="h-4 w-4" />
                    Show preview
                </button>
            </div>
        );
    }

    return (
        <div className="space-y-3" data-testid="device-preview">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="font-semibold">{label}</Label>
                <div
                    className="flex items-center gap-1"
                    role="group"
                    aria-label="Preview size"
                >
                    {DEVICES.map((item) => {
                        const Icon = item.icon;
                        return (
                            <button
                                key={item.key}
                                type="button"
                                aria-pressed={device === item.key}
                                aria-label={item.label}
                                title={item.label}
                                onClick={() => setDevice(item.key)}
                                className={`flex h-8 items-center gap-1 rounded border border-black px-2 text-xs ${device === item.key ? "bg-black text-white" : "bg-white text-black hover:bg-neutral-200"}`}
                            >
                                <Icon className="h-4 w-4" />
                                {item.label}
                            </button>
                        );
                    })}
                    {startClosed && (
                        <button
                            type="button"
                            aria-label="Hide preview"
                            title="Hide preview"
                            onClick={() => setOpen(false)}
                            className="flex h-8 w-8 items-center justify-center rounded border border-black bg-white text-black hover:bg-neutral-200"
                        >
                            <EyeOff className="h-4 w-4" />
                        </button>
                    )}
                    <button
                        type="button"
                        aria-label="Refresh preview"
                        title="Refresh preview"
                        disabled={!saved}
                        onClick={() => setVersion((count) => count + 1)}
                        className="flex h-8 w-8 items-center justify-center rounded border border-black bg-white text-black hover:bg-neutral-200 disabled:opacity-40"
                    >
                        <RefreshCw className="h-4 w-4" />
                    </button>
                </div>
            </div>
            {saved ? (
                <>
                    <div className="flex justify-center rounded-md bg-neutral-100 p-3">
                        <iframe
                            key={`${device}-${version}`}
                            src={url}
                            title={`Preview at ${current.label} width`}
                            style={{ width: current.width, maxWidth: "100%", height }}
                            className="rounded border bg-white"
                        />
                    </div>
                    {note && (
                        <p className="text-xs text-muted-foreground">{note}</p>
                    )}
                </>
            ) : (
                <p className="text-sm text-muted-foreground">
                    Save once to see a preview.
                </p>
            )}
        </div>
    );
}
