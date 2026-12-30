import React, { useCallback, useEffect, useState } from "react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Address, Media } from "@courselit/common-models";
import { FetchBuilder } from "@courselit/utils";
import { useToast } from "@/hooks/use-toast";

type Item = { mediaId: string; originalFileName: string; thumbnail?: string; file?: string; caption?: string };

interface Props {
    address: Address;
    disabled?: boolean;
    onSuccess: (media: Media) => void;
    /** Classes for the button (default: full width, as under Upload). */
    buttonClassName?: string;
}

/**
 * "Choose from library": the site's public pictures, to use one again instead of uploading it a second time.
 * A picture chosen here is marked shared on the server, so taking it off one page never deletes the file.
 */
export function MediaLibraryDialog({ address, disabled = false, onSuccess, buttonClassName = "w-full" }: Props) {
    const [open, setOpen] = useState(false);
    const [items, setItems] = useState<Item[]>([]);
    const [page, setPage] = useState(1);
    const [more, setMore] = useState(false);
    const [busy, setBusy] = useState(false);
    const [picking, setPicking] = useState("");
    const { toast } = useToast();

    const load = useCallback(
        async (p: number) => {
            setBusy(true);
            try {
                const r = await new FetchBuilder()
                    .setUrl(`${address.backend}/api/media/library?page=${p}`)
                    .setHttpMethod("GET")
                    .setIsGraphQLEndpoint(false)
                    .build()
                    .exec();
                setItems((old) => (p === 1 ? r.items : [...old, ...r.items]));
                setMore(!!r.hasMore);
                setPage(p);
            } catch (err: any) {
                toast({ title: "Could not open the library", description: err.message, variant: "destructive" });
            } finally {
                setBusy(false);
            }
        },
        [address.backend, toast],
    );

    useEffect(() => {
        if (open) load(1);
    }, [open, load]);

    const pick = async (item: Item) => {
        setPicking(item.mediaId);
        try {
            const r = await new FetchBuilder()
                .setUrl(`${address.backend}/api/media/library`)
                .setHttpMethod("POST")
                .setPayload(JSON.stringify({ mediaId: item.mediaId }))
                .setHeaders({ "Content-Type": "application/json" })
                .setIsGraphQLEndpoint(false)
                .build()
                .exec();
            onSuccess(r.media as Media);
            setOpen(false);
        } catch (err: any) {
            toast({ title: "Could not use that picture", description: err.message, variant: "destructive" });
        } finally {
            setPicking("");
        }
    };

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button className={buttonClassName} size="sm" variant="outline" disabled={disabled} data-testid="library-open">
                    Choose from library
                </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl">
                <DialogHeader>
                    <DialogTitle>Picture library</DialogTitle>
                    <DialogDescription>
                        Pictures already uploaded to this site. Using one here does not copy it, and taking it off a page
                        keeps it in the library.
                    </DialogDescription>
                </DialogHeader>
                <div className="grid max-h-[60vh] grid-cols-3 gap-3 overflow-y-auto sm:grid-cols-4" data-testid="library-grid">
                    {items.map((it) => (
                        <button
                            type="button"
                            key={it.mediaId}
                            className="flex flex-col gap-1 rounded border p-1 text-left hover:border-primary disabled:opacity-50"
                            disabled={!!picking}
                            onClick={() => pick(it)}
                            data-testid="library-item"
                            title={it.originalFileName}
                        >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                                src={it.file || it.thumbnail}
                                loading="lazy"
                                alt={it.caption || it.originalFileName}
                                className="aspect-square w-full rounded bg-muted object-contain"
                            />
                            <span className="truncate text-xs text-muted-foreground">{it.originalFileName}</span>
                        </button>
                    ))}
                    {!busy && items.length === 0 && (
                        <p className="col-span-full py-6 text-center text-sm text-muted-foreground">
                            No pictures yet. Upload one and it will be here next time.
                        </p>
                    )}
                </div>
                {more && (
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => load(page + 1)}>
                        {busy ? "Loading…" : "Show more"}
                    </Button>
                )}
            </DialogContent>
        </Dialog>
    );
}
