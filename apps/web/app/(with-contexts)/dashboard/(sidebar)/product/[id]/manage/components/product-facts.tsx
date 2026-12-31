"use client";

import { countryOf, taxOf } from "@courselit/utils";
import { useContext, useState } from "react";
import { SiteInfoContext } from "@components/contexts";
import { ProductPrinting } from "./product-printing";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@courselit/components-library";
import { TOAST_TITLE_ERROR, TOAST_TITLE_SUCCESS } from "@ui-config/strings";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import { configFor, kindOf } from "@/lib/product-kinds";
import type { ProductDetails } from "@/lib/product-details";
import { CarouselEditor } from "@/app/(with-contexts)/dashboard/(sidebar)/product/[id]/content/section/[section]/lesson/carousel-editor";

const MUTATION_UPDATE_DETAILS = `
    mutation UpdateDetails($courseId: String!, $details: String!) {
        updateCourse(courseData: { id: $courseId, details: $details }) {
            courseId
            details
        }
    }
`;

const FACT_ORDER = [
    "by",
    "publisher",
    "year",
    "isbn",
    "pages",
    "language",
    "genre",
] as const;

/**
 * The facts of a book, album, piece of art, game or program: who made it, who
 * published it, when, notes and extra pictures. The cover is the product's
 * featured picture and the blurb is its description (both above).
 */
export default function ProductFacts({ product }: { product: any }) {
    const siteinfo = useContext(SiteInfoContext);
    const home = countryOf(siteinfo);
    const tax = taxOf(siteinfo);
    const { toast } = useToast();
    const fetch = useGraphQLFetch();
    const config = configFor(kindOf(product ?? {}));
    const [details, setDetails] = useState<ProductDetails>(
        (product?.details as ProductDetails) ?? {},
    );
    const [loading, setLoading] = useState(false);

    if (!config) return null;

    const save = async () => {
        if (!product?.courseId) return;
        try {
            setLoading(true);
            const response = await fetch
                .setPayload({
                    query: MUTATION_UPDATE_DETAILS,
                    variables: {
                        courseId: product.courseId,
                        details: JSON.stringify(details),
                    },
                })
                .build()
                .exec();
            if (response?.updateCourse) {
                // Pictures now have their permanent addresses.
                setDetails(response.updateCourse.details ?? details);
                toast({
                    title: TOAST_TITLE_SUCCESS,
                    description: "Details saved",
                });
            }
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="space-y-6" data-testid="product-facts">
            <div className="space-y-1">
                <Label className="text-base font-semibold">Details</Label>
                <p className="text-sm text-muted-foreground">
                    Shown on the product&apos;s &quot;{config.aboutLabel}&quot;
                    page. The cover is the featured picture above, and the
                    description is the {config.descriptionLabel.toLowerCase()}.
                </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
                {FACT_ORDER.filter((field) => config.facts[field]).map(
                    (field) => (
                        <div key={field} className="space-y-1">
                            <Label htmlFor={`fact-${field}`}>
                                {config.facts[field]}
                            </Label>
                            <Input
                                id={`fact-${field}`}
                                value={details[field] ?? ""}
                                onChange={(event) =>
                                    setDetails({
                                        ...details,
                                        [field]: event.target.value,
                                    })
                                }
                            />
                        </div>
                    ),
                )}
            </div>

            <div className="space-y-1">
                <Label htmlFor="fact-notes">{config.notesLabel}</Label>
                <Textarea
                    id="fact-notes"
                    rows={8}
                    value={details.notes ?? ""}
                    onChange={(event) =>
                        setDetails({ ...details, notes: event.target.value })
                    }
                />
            </div>

            {kindOf(product ?? {}) === "album" && (
                <label className="flex items-start gap-2 text-sm">
                    <input
                        type="checkbox"
                        className="mt-1"
                        checked={details.allowAlbumDownload === true}
                        onChange={(event) =>
                            setDetails({
                                ...details,
                                allowAlbumDownload: event.target.checked,
                            })
                        }
                    />
                    <span>
                        <strong>Offer the whole album as a download.</strong>{" "}
                        People who own it get all the tracks in one folder named
                        after the album. Off by default. To let people download a
                        single track, turn that on in the track itself.
                    </span>
                </label>
            )}

            <label className="flex items-start gap-2 text-sm">
                <input
                    type="checkbox"
                    className="mt-1"
                    checked={details.hideAbout !== true}
                    onChange={(event) =>
                        setDetails({
                            ...details,
                            hideAbout: !event.target.checked,
                        })
                    }
                />
                <span>
                    <strong>Show the &quot;{config.aboutLabel}&quot; page.</strong>{" "}
                    A menu entry for people who own it, with the cover, blurb,
                    facts and notes, and a button into the work. Untick to leave
                    it out for this product.
                </span>
            </label>

            <div className="space-y-2" data-testid="product-physical">
                <label className="flex items-start gap-2 text-sm">
                    <input
                        type="checkbox"
                        className="mt-1"
                        checked={details.physical?.enabled === true}
                        onChange={(event) =>
                            setDetails({
                                ...details,
                                physical: event.target.checked
                                    ? { enabled: true, stock: null, shipAu: 0, shipWorld: null, makingTime: "", ...(details.physical ?? {}) }
                                    : undefined,
                            })
                        }
                    />
                    <span>
                        <strong>This is a physical item that is posted.</strong> At checkout the buyer gives a delivery address and pays the
                        postage you set; the order appears under Orders.
                        {tax ? ` Prices include ${tax.name}, and so does the postage.` : ""}
                    </span>
                </label>
                {details.physical?.enabled && (
                    <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1">
                            <Label htmlFor="phys-stock">{details.physical.variants?.length ? "In stock (counted by combination: see Printing below)" : "In stock (leave empty if made to order)"}</Label>
                            <Input id="phys-stock" type="number" min={0} disabled={!!details.physical.variants?.length} value={details.physical.stock ?? ""} onChange={(event) => setDetails({ ...details, physical: { ...details.physical!, stock: event.target.value === "" ? null : Number(event.target.value) } })} />
                        </div>
                        <div className="space-y-1">
                            <Label htmlFor="phys-au">Postage within {home.name} ({(siteinfo.currencyISOCode || "aud").toUpperCase()})</Label>
                            <Input id="phys-au" type="number" min={0} step="0.01" value={details.physical.shipAu} onChange={(event) => setDetails({ ...details, physical: { ...details.physical!, shipAu: Number(event.target.value) } })} />
                        </div>
                        <p className="self-end text-sm text-muted-foreground">
                            Posted within {home.name} only. Overseas orders are handled by the print-on-demand partner.
                        </p>
                        <div className="space-y-1">
                            <Label htmlFor="phys-time">Making and posting time</Label>
                            <Input id="phys-time" placeholder="Ships in 2-3 weeks" value={details.physical.makingTime} onChange={(event) => setDetails({ ...details, physical: { ...details.physical!, makingTime: event.target.value } })} />
                        </div>
                    </div>
                )}
                {details.physical?.enabled && (
                    <ProductPrinting physical={details.physical} onChange={(next) => setDetails({ ...details, physical: next })} />
                )}
            </div>

            <div className="space-y-2" data-testid="product-sources">
                <Label className="text-base font-semibold">
                    {details.externalOnly ? "Available from" : "Also available from"}
                </Label>
                <p className="text-sm text-muted-foreground">
                    Other places to buy or find this (Redbubble, a bookshop,
                    Steam…). They are shown on the product page, and people
                    who got it there can mark it as theirs so it appears in My
                    content with a link back.
                </p>
                {(details.sources ?? []).map((source, index) => (
                    <div key={index} className="flex gap-2">
                        <Input
                            aria-label="Name of the shop"
                            placeholder="Redbubble"
                            className="w-40"
                            value={source.label}
                            onChange={(event) => {
                                const sources = [...(details.sources ?? [])];
                                sources[index] = {
                                    ...source,
                                    label: event.target.value,
                                };
                                setDetails({ ...details, sources });
                            }}
                        />
                        <Input
                            aria-label="Address"
                            placeholder="https://…"
                            value={source.url}
                            onChange={(event) => {
                                const sources = [...(details.sources ?? [])];
                                sources[index] = {
                                    ...source,
                                    url: event.target.value,
                                };
                                setDetails({ ...details, sources });
                            }}
                        />
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                                setDetails({
                                    ...details,
                                    sources: (details.sources ?? []).filter(
                                        (_, i) => i !== index,
                                    ),
                                })
                            }
                        >
                            Remove
                        </Button>
                    </div>
                ))}
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                        setDetails({
                            ...details,
                            sources: [
                                ...(details.sources ?? []),
                                { label: "", url: "" },
                            ],
                        })
                    }
                >
                    Add a place
                </Button>
                <label className="flex items-start gap-2 text-sm">
                    <input
                        type="checkbox"
                        className="mt-1"
                        checked={details.externalOnly === true}
                        onChange={(event) =>
                            setDetails({
                                ...details,
                                externalOnly: event.target.checked,
                            })
                        }
                    />
                    <span>
                        <strong>Only sold elsewhere.</strong> The page lists
                        these places and offers no purchase here (leave the
                        product without a price). Addresses must start with
                        https://.
                    </span>
                </label>
            </div>

            {config.photosLabel && (
                <div className="space-y-2">
                    <Label>{config.photosLabel}</Label>
                    <CarouselEditor
                        content={details.photos}
                        onChange={(photos) =>
                            setDetails({ ...details, photos })
                        }
                    />
                </div>
            )}

            <Button type="button" onClick={() => void save()} disabled={loading}>
                {loading ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                    <Save className="mr-2 h-4 w-4" />
                )}
                Save details
            </Button>
            <Separator />
        </div>
    );
}
