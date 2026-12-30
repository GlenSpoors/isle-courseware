"use client";

import { useEffect, useState } from "react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@courselit/components-library";
import { TOAST_TITLE_ERROR, TOAST_TITLE_SUCCESS } from "@ui-config/strings";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import { PRODUCT_KINDS, kindOf } from "@/lib/product-kinds";

const MUTATION_UPDATE_BRAND = `
    mutation UpdateBrand($courseId: String!, $brand: String!) {
        updateCourse(courseData: { id: $courseId, brand: $brand }) {
            courseId
            brand
        }
    }
`;

const MUTATION_UPDATE_THEME = `
    mutation UpdateTheme($courseId: String!, $themeId: String!) {
        updateCourse(courseData: { id: $courseId, themeId: $themeId }) {
            courseId
            themeId
        }
    }
`;

const MUTATION_UPDATE_KIND = `
    mutation UpdateKind($courseId: String!, $kind: String!) {
        updateCourse(courseData: { id: $courseId, kind: $kind }) {
            courseId
            kind
        }
    }
`;

/**
 * What this product is (album, book, game…): used for labels and for filtering
 * the shop and the library. Saves when a kind is chosen.
 */
export default function ProductKind({ product }: { product: any }) {
    const { toast } = useToast();
    const fetch = useGraphQLFetch();
    const [kind, setKind] = useState<string>(kindOf(product ?? {}));
    const [loading, setLoading] = useState(false);
    const [brand, setBrand] = useState<string>(product?.brand ?? "");
    const [themeId, setThemeId] = useState<string>(product?.themeId ?? "");
    const [themes, setThemes] = useState<{ themeId: string; name: string }[] | null>(null);

    // The themes to choose from (only people who can manage the site may list them).
    useEffect(() => {
        let cancelled = false;
        fetch
            .setPayload({ query: `query { themes: getThemes { system { themeId name } custom { themeId name } } }` })
            .build()
            .exec()
            .then((response: any) => {
                if (!cancelled) setThemes([...(response?.themes?.custom ?? []), ...(response?.themes?.system ?? [])]);
            })
            .catch(() => !cancelled && setThemes(null));
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const saveTheme = async (next: string) => {
        if (!product?.courseId) return;
        const previous = themeId;
        setThemeId(next);
        try {
            setLoading(true);
            await fetch
                .setPayload({ query: MUTATION_UPDATE_THEME, variables: { courseId: product.courseId, themeId: next } })
                .build()
                .exec();
            toast({ title: TOAST_TITLE_SUCCESS, description: "Theme saved" });
        } catch (err: any) {
            setThemeId(previous);
            toast({ title: TOAST_TITLE_ERROR, description: err.message, variant: "destructive" });
        } finally {
            setLoading(false);
        }
    };

    const saveBrand = async () => {
        if (!product?.courseId || brand === (product?.brand ?? "")) return;
        try {
            setLoading(true);
            await fetch
                .setPayload({
                    query: MUTATION_UPDATE_BRAND,
                    variables: { courseId: product.courseId, brand: brand.trim() },
                })
                .build()
                .exec();
            toast({ title: TOAST_TITLE_SUCCESS, description: "Brand saved" });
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

    const choose = async (next: string) => {
        if (next === kind || !product?.courseId) return;
        const previous = kind;
        setKind(next);
        try {
            setLoading(true);
            await fetch
                .setPayload({
                    query: MUTATION_UPDATE_KIND,
                    variables: { courseId: product.courseId, kind: next },
                })
                .build()
                .exec();
            toast({ title: TOAST_TITLE_SUCCESS, description: "Kind saved" });
        } catch (err: any) {
            setKind(previous);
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
        <div className="space-y-4" data-testid="product-kind">
            <div className="space-y-0.5">
                <Label className="text-base font-semibold">Kind</Label>
                <p className="text-sm text-muted-foreground">
                    What this product is. Shown on its card and used to filter
                    the shop and the library.
                </p>
            </div>
            <div className="flex flex-wrap gap-2" role="radiogroup">
                {PRODUCT_KINDS.map((item) => (
                    <Button
                        key={item.value}
                        type="button"
                        role="radio"
                        aria-checked={kind === item.value}
                        variant="outline"
                        disabled={loading}
                        className={
                            kind === item.value
                                ? "border-black bg-black text-white hover:bg-black hover:text-white"
                                : "border-black bg-white text-black hover:bg-neutral-200 hover:text-black"
                        }
                        onClick={() => void choose(item.value)}
                    >
                        {item.label}
                    </Button>
                ))}
            </div>
            <div className="space-y-1">
                <Label htmlFor="product-brand">Brand</Label>
                <Input
                    id="product-brand"
                    placeholder="e.g. Example Media (optional)"
                    value={brand}
                    disabled={loading}
                    onChange={(event) => setBrand(event.target.value)}
                    onBlur={() => void saveBrand()}
                />
                <p className="text-xs text-muted-foreground">
                    Used to filter products, to offer the right pricing plans and to pick the brand&apos;s theme.
                </p>
            </div>
            {themes && (
                <div className="space-y-1">
                    <Label htmlFor="product-theme">Theme</Label>
                    <select
                        id="product-theme"
                        className="h-9 w-full max-w-xs rounded border border-black bg-white px-2 text-sm"
                        value={themeId}
                        disabled={loading}
                        onChange={(event) => void saveTheme(event.target.value)}
                    >
                        <option value="">Automatic (the brand&apos;s theme, else the site&apos;s)</option>
                        {themes.map((theme) => (
                            <option key={theme.themeId} value={theme.themeId}>
                                {theme.name}
                            </option>
                        ))}
                    </select>
                    <p className="text-xs text-muted-foreground">
                        The colours and fonts people see inside this product.{" "}
                        <a className="underline" href="/dashboard/themes">
                            Manage themes
                        </a>
                    </p>
                </div>
            )}
            <Separator />
        </div>
    );
}
