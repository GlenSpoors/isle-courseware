"use client";

import { useContext, useRef, useState } from "react";
import NextLink from "next/link";
import { Loader2, Save, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { MediaLibraryDialog, useMediaLit, useToast } from "@courselit/components-library";
import { AddressContext } from "@components/contexts";
import { TOAST_TITLE_ERROR, TOAST_TITLE_SUCCESS } from "@ui-config/strings";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import { kindOf } from "@/lib/product-kinds";
import {
    LOOK_FONTS,
    lookCss,
    lookFor,
    lookPicture,
    lookStyle,
    type LookRole,
    type ProductLook,
} from "@/lib/product-look";

const MUTATION = `
    mutation UpdateLook($courseId: String!, $details: String!) {
        updateCourse(courseData: { id: $courseId, details: $details }) {
            courseId
            details
        }
    }
`;

const button = "border-black bg-white text-black hover:bg-neutral-200 hover:text-black";
const select = "h-9 w-full rounded border border-black bg-white px-2 text-sm text-black";

/** A colour box that can be left unset ("Theme's"). `alpha` offers see-through levels for panels. */
function Colour({ label, value, onChange, alpha }: { label: string; value?: string; onChange: (v?: string) => void; alpha?: boolean }) {
    const base = value ? value.slice(0, 7) : "#000000";
    const level = value && value.length === 9 ? value.slice(7) : "ff";
    return (
        <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="w-44">{label}</span>
            <input type="color" aria-label={label} className="h-8 w-10 rounded border border-black bg-white" value={base} onChange={(e) => onChange(e.target.value + (alpha ? level : ""))} />
            {alpha && value && (
                <select aria-label={`${label}: how solid`} className="h-8 rounded border border-black bg-white px-1 text-xs text-black" value={level} onChange={(e) => onChange(base + e.target.value)}>
                    <option value="ff">Solid</option>
                    <option value="cc">Mostly solid</option>
                    <option value="99">Half</option>
                    <option value="66">Faint</option>
                </select>
            )}
            {value ? (
                <Button type="button" size="sm" variant="outline" className={button} onClick={() => onChange(undefined)}>
                    Theme&apos;s
                </Button>
            ) : (
                <span className="text-xs text-muted-foreground">theme&apos;s</span>
            )}
        </div>
    );
}

/** Background, headings and decoration for one product, with a sample that updates as they are chosen. */
export default function ProductLookEditor({ product }: { product: any }) {
    const { toast } = useToast();
    const fetch = useGraphQLFetch();
    const address = useContext(AddressContext);
    const [look, setLook] = useState<ProductLook>((product?.details?.look as ProductLook) ?? {});
    const [busy, setBusy] = useState("");
    const [saving, setSaving] = useState(false);
    const input = useRef<HTMLInputElement | null>(null);
    const role = useRef<LookRole>("background");
    const upload = useMediaLit({
        signatureEndpoint: `${address.backend}/api/media/presigned`,
        access: "public",
    });

    if (!product?.courseId) return null;
    const kind = kindOf(product);
    const set = (change: Partial<ProductLook>) => setLook((now) => ({ ...now, ...change }));
    const pictures = look.pictures?.items ?? [];

    const choose = (which: LookRole) => {
        role.current = which;
        input.current?.click();
    };
    const add = async (file?: File) => {
        if (!file) return;
        if (!file.type.startsWith("image/")) {
            toast({ title: TOAST_TITLE_ERROR, description: "Choose a picture.", variant: "destructive" });
            return;
        }
        const which = role.current;
        setBusy(which);
        try {
            const media = await upload.uploadFile(file, { caption: file.name });
            set({ pictures: { items: [...pictures.filter((p) => p.role !== which), { role: which, mediaId: media.mediaId, kind: "image", file: media.file, thumbnail: media.thumbnail }] } });
        } catch (err: any) {
            toast({ title: TOAST_TITLE_ERROR, description: err.message, variant: "destructive" });
        } finally {
            setBusy("");
        }
    };

    const save = async () => {
        try {
            setSaving(true);
            const response = await fetch
                .setPayload({ query: MUTATION, variables: { courseId: product.courseId, details: JSON.stringify({ onlyLook: true, look }) } })
                .build()
                .exec();
            setLook(response?.updateCourse?.details?.look ?? {});
            toast({ title: TOAST_TITLE_SUCCESS, description: "Look saved" });
        } catch (err: any) {
            toast({ title: TOAST_TITLE_ERROR, description: err.message, variant: "destructive" });
        } finally {
            setSaving(false);
        }
    };

    const shown = lookFor({ kind, details: { look }, cover: product.featuredImage?.file });

    const picture = (which: LookRole, label: string) => {
        const now = lookPicture(look, which);
        return (
            <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="w-44">{label}</span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {now && <img src={now.thumbnail || now.file} alt="" className="h-10 w-10 rounded border bg-muted object-contain" />}
                <Button type="button" size="sm" variant="outline" className={button} disabled={!!busy} onClick={() => choose(which)}>
                    {busy === which ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Upload className="mr-1 h-4 w-4" />}
                    {now ? "Change" : "Add"}
                </Button>
                <MediaLibraryDialog
                    address={address}
                    disabled={!!busy}
                    buttonClassName={button}
                    onSuccess={(media: any) =>
                        set({ pictures: { items: [...pictures.filter((p) => p.role !== which), { role: which, mediaId: media.mediaId, kind: "image", file: media.file, thumbnail: media.thumbnail }] } })
                    }
                />
                {now && (
                    <Button type="button" size="sm" variant="outline" className={button} onClick={() => set({ pictures: { items: pictures.filter((p) => p.role !== which) } })}>
                        Remove
                    </Button>
                )}
            </div>
        );
    };

    return (
        // A form, so the page's save bar and "leave without saving?" know about it.
        <form
            className="space-y-4"
            data-testid="product-look"
            onSubmit={(event) => {
                event.preventDefault();
                void save();
            }}
        >
            <Separator />
            <div>
                <h2 className="text-xl font-semibold">Look</h2>
                <p className="text-sm text-muted-foreground">
                    Background and headings for this {kind === "course" ? "course" : kind}, on its page and inside it.
                    {kind === "album" && " With nothing set here, an album is shown on its cover, darkened."}
                </p>
            </div>
            <input ref={input} type="file" accept="image/*" className="hidden" aria-label="Picture for the look" onChange={(e) => { void add(e.target.files?.[0]); e.target.value = ""; }} />
            <div className="grid gap-6 lg:grid-cols-2">
                <div className="space-y-3">
                    <h3 className="text-sm font-semibold">Background</h3>
                    {picture("background", "Background picture")}
                    <label className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="w-44">Darken the picture</span>
                        <input type="range" min={0} max={95} step={5} className="h-6 accent-black" value={look.overlay ?? (kind === "album" ? 80 : 60)} onChange={(e) => set({ overlay: Number(e.target.value) })} />
                        <span className="tabular-nums">{look.overlay ?? (kind === "album" ? 80 : 60)}%</span>
                    </label>
                    <Colour label="Background colour" value={look.bgColor} onChange={(v) => set({ bgColor: v })} />
                    <Colour label="Text colour" value={look.textColor} onChange={(v) => set({ textColor: v })} />
                    {kind === "album" && <Colour label="Player panel" value={look.panelColor} alpha onChange={(v) => set({ panelColor: v })} />}
                </div>
                <div className="space-y-3">
                    <h3 className="text-sm font-semibold">Headings</h3>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                        <Label className="w-44" htmlFor="look-font">Lettering</Label>
                        <select id="look-font" className={`${select} max-w-60`} value={look.headingFont ?? ""} onChange={(e) => set({ headingFont: e.target.value || undefined })}>
                            <option value="">Theme&apos;s</option>
                            {LOOK_FONTS.map((f) => (
                                <option key={f.value} value={f.value}>{f.label}</option>
                            ))}
                        </select>
                    </div>
                    <Colour label="Heading colour" value={look.headingColor} onChange={(v) => set({ headingColor: v })} />
                    <label className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="w-44">Title size (pixels)</span>
                        <input type="number" min={20} max={120} placeholder="usual" className="h-9 w-24 rounded border border-black bg-white px-2 text-black" value={look.headingSize ?? ""} onChange={(e) => set({ headingSize: e.target.value ? Number(e.target.value) : undefined })} />
                    </label>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                        <Label className="w-44" htmlFor="look-align">Title position</Label>
                        <select id="look-align" className={`${select} max-w-40`} value={look.headingAlign ?? ""} onChange={(e) => set({ headingAlign: (e.target.value || undefined) as ProductLook["headingAlign"] })}>
                            <option value="">Usual</option>
                            <option value="left">Left</option>
                            <option value="center">Centre</option>
                            <option value="right">Right</option>
                        </select>
                    </div>
                    <Colour label="Band behind the title" value={look.headingPanel} alpha onChange={(v) => set({ headingPanel: v })} />
                    {kind === "album" && (
                        <>
                            {picture("left", "Picture left of the title")}
                            {picture("right", "Picture right of the title")}
                            <label className="flex items-center gap-2 text-sm">
                                <input type="checkbox" checked={look.showPictures !== false} onChange={(e) => set({ showPictures: e.target.checked ? undefined : false })} />
                                Show the album photos (back cover and so on) under the player
                            </label>
                        </>
                    )}
                </div>
            </div>

            <div className="isle-look overflow-hidden rounded-md border bg-background p-4 text-foreground" style={lookStyle(shown)} data-testid="look-sample">
                <style>{lookCss(shown)}</style>
                <h2 className="isle-title text-3xl font-semibold">{product.title}</h2>
                <p className="mt-2 text-sm">A sample: the words on this page look like this.</p>
            </div>

            <div className="flex flex-wrap gap-2">
                <Button type="submit" data-keep disabled={saving || !!busy}>
                    {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Save look
                </Button>
                <Button type="button" variant="outline" className={button} onClick={() => setLook({})}>
                    Clear (then Save)
                </Button>
                <Button type="button" variant="outline" className={button} asChild>
                    <NextLink href={`/dashboard/product/${product.courseId}/preview`}>Preview</NextLink>
                </Button>
            </div>
        </form>
    );
}
