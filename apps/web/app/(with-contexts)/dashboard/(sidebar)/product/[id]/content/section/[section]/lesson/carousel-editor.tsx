"use client";

import { useContext, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AddressContext } from "@components/contexts";
import { MediaLibraryDialog, useMediaLit, useToast } from "@courselit/components-library";
import { TOAST_TITLE_ERROR } from "@ui-config/strings";
import type { CarouselItem } from "@/lib/carousel";

interface CarouselEditorProps {
    content?: { items?: CarouselItem[] };
    onChange: (content: { items: CarouselItem[] }) => void;
}

/**
 * Edit a carousel: add pictures and short videos (click or drop), caption them,
 * reorder and remove.
 */
export function CarouselEditor({ content, onChange }: CarouselEditorProps) {
    const address = useContext(AddressContext);
    const { toast } = useToast();
    const [items, setItems] = useState<CarouselItem[]>(content?.items ?? []);
    const [busy, setBusy] = useState("");
    const [dragging, setDragging] = useState(false);
    const input = useRef<HTMLInputElement | null>(null);
    const upload = useMediaLit({
        signatureEndpoint: `${address.backend}/api/media/presigned`,
        access: "public",
    });

    const update = (next: CarouselItem[]) => {
        setItems(next);
        onChange({ items: next });
    };

    const addFiles = async (files: File[]) => {
        const accepted = files.filter(
            (file) =>
                file.type.startsWith("image/") || file.type.startsWith("video/"),
        );
        if (accepted.length < files.length) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: "Only pictures and videos can go in a carousel.",
                variant: "destructive",
            });
        }
        let next = items;
        for (let i = 0; i < accepted.length; i++) {
            const file = accepted[i];
            setBusy(`Uploading ${file.name} (${i + 1} of ${accepted.length})…`);
            try {
                const media = await upload.uploadFile(file, {
                    caption: file.name,
                });
                next = [
                    ...next,
                    {
                        mediaId: media.mediaId,
                        kind: file.type.startsWith("video/") ? "video" : "image",
                        file: media.file,
                        thumbnail: media.thumbnail,
                        caption: "",
                        alt: "",
                    },
                ];
                update(next);
            } catch (err: any) {
                toast({
                    title: TOAST_TITLE_ERROR,
                    description: `${file.name}: ${err.message}`,
                    variant: "destructive",
                });
            }
        }
        setBusy("");
    };

    const move = (index: number, by: -1 | 1) => {
        const target = index + by;
        if (target < 0 || target >= items.length) return;
        const next = [...items];
        [next[index], next[target]] = [next[target], next[index]];
        update(next);
    };

    return (
        <div className="space-y-4" data-testid="carousel-editor">
            <div
                className={`rounded-md border-2 border-dashed p-4 text-center text-sm ${dragging ? "border-black bg-neutral-100" : "border-neutral-300"}`}
                onDragOver={(event) => {
                    if (event.dataTransfer.types.includes("Files")) {
                        event.preventDefault();
                        event.stopPropagation();
                        setDragging(true);
                    }
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                    event.preventDefault();
                    // Keep the drop here: do not let the session page add parts as well.
                    event.stopPropagation();
                    setDragging(false);
                    void addFiles(Array.from(event.dataTransfer.files));
                }}
            >
                <p className="mb-2 text-muted-foreground">
                    Drop pictures and short videos here, or
                </p>
                <Button
                    type="button"
                    variant="outline"
                    className="border-black bg-white text-black hover:bg-neutral-200 hover:text-black"
                    onClick={() => input.current?.click()}
                    disabled={!!busy}
                >
                    <Upload className="mr-2 h-4 w-4" />
                    Choose files
                </Button>{" "}
                <MediaLibraryDialog
                    address={address}
                    disabled={!!busy}
                    buttonClassName="border-black bg-white text-black hover:bg-neutral-200 hover:text-black"
                    onSuccess={(media: any) =>
                        update([
                            ...items,
                            {
                                mediaId: media.mediaId,
                                kind: "image",
                                file: media.file,
                                thumbnail: media.thumbnail,
                                caption: "",
                                alt: "",
                            },
                        ])
                    }
                />
                <input
                    ref={input}
                    type="file"
                    multiple
                    accept="image/*,video/mp4,video/quicktime"
                    className="hidden"
                    onChange={(event) => {
                        void addFiles(Array.from(event.target.files ?? []));
                        event.target.value = "";
                    }}
                />
                {busy && (
                    <p className="mt-2 font-medium" data-testid="carousel-upload-status">
                        {busy}
                    </p>
                )}
            </div>
            {items.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                    No slides yet.
                </p>
            ) : (
                <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {items.map((item, index) => (
                        <li
                            key={item.mediaId}
                            className="space-y-2 rounded-md border p-2"
                            data-testid="carousel-item"
                        >
                            <div className="flex aspect-video items-center justify-center overflow-hidden rounded bg-neutral-100">
                                {item.kind === "video" ? (
                                    <video
                                        src={item.file}
                                        className="h-full w-full object-contain"
                                        muted
                                    />
                                ) : (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                        // The whole picture, in its own shape (the thumbnail is cut square).
                                        src={item.file || item.thumbnail}
                                        alt={item.alt || ""}
                                        className="h-full w-full object-contain"
                                    />
                                )}
                            </div>
                            <Input
                                aria-label={`Title for slide ${index + 1}`}
                                placeholder="Title (optional)"
                                value={item.title ?? ""}
                                onChange={(event) =>
                                    update(
                                        items.map((other, i) =>
                                            i === index
                                                ? {
                                                      ...other,
                                                      title: event.target.value,
                                                  }
                                                : other,
                                        ),
                                    )
                                }
                            />
                            <Textarea
                                aria-label={`Description for slide ${index + 1}`}
                                placeholder="Description (optional)"
                                rows={2}
                                value={item.description ?? ""}
                                onChange={(event) =>
                                    update(
                                        items.map((other, i) =>
                                            i === index
                                                ? {
                                                      ...other,
                                                      description:
                                                          event.target.value,
                                                  }
                                                : other,
                                        ),
                                    )
                                }
                            />
                            <Input
                                aria-label={`Caption for slide ${index + 1}`}
                                placeholder="Caption (optional)"
                                value={item.caption ?? ""}
                                onChange={(event) =>
                                    update(
                                        items.map((other, i) =>
                                            i === index
                                                ? {
                                                      ...other,
                                                      caption: event.target.value,
                                                  }
                                                : other,
                                        ),
                                    )
                                }
                            />
                            <div className="flex items-center justify-between">
                                <span className="text-xs text-muted-foreground">
                                    {index + 1} of {items.length}
                                </span>
                                <span className="flex gap-1">
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        aria-label="Move slide earlier"
                                        disabled={index === 0}
                                        onClick={() => move(index, -1)}
                                    >
                                        <ArrowLeft className="h-4 w-4" />
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        aria-label="Move slide later"
                                        disabled={index === items.length - 1}
                                        onClick={() => move(index, 1)}
                                    >
                                        <ArrowRight className="h-4 w-4" />
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        aria-label="Remove slide"
                                        onClick={() =>
                                            update(
                                                items.filter(
                                                    (_, i) => i !== index,
                                                ),
                                            )
                                        }
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </Button>
                                </span>
                            </div>
                        </li>
                    ))}
                </ol>
            )}
        </div>
    );
}
