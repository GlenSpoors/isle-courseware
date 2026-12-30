"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, Pencil, Plus, Trash2 } from "lucide-react";
import DashboardContent from "@components/admin/dashboard-content";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@courselit/components-library";
import { UIConstants } from "@courselit/common-models";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import { useProducts } from "@/hooks/use-products";
import { TOAST_TITLE_ERROR, TOAST_TITLE_SUCCESS } from "@ui-config/strings";
import { fontFamilyOptions } from "@components/admin/page-editor/theme-editor/tailwind-to-human-readable";
import { SPACING_CHOICES, simpleFromTheme, type SimpleColors, type SimpleTheme } from "@/lib/simple-theme";
import type { ThemePreset } from "@/lib/theme-presets";

const { permissions } = UIConstants;

type ThemeRow = { themeId: string; name: string; theme: any; builtin: boolean };

const COLOUR_FIELDS: { key: keyof SimpleColors; label: string; help?: string }[] = [
    { key: "background", label: "Page background" },
    { key: "surface", label: "Cards and panels" },
    { key: "text", label: "Text" },
    { key: "muted", label: "Quiet text" },
    { key: "accent", label: "Accent (buttons, links)" },
    { key: "border", label: "Lines and borders" },
    { key: "headerBg", label: "Menu bar" },
    { key: "headerText", label: "Menu bar text" },
];

const FONT_GROUPS = Object.entries(fontFamilyOptions) as [string, readonly { label: string; value: string }[]][];

type Draft = { themeId?: string; name: string; baseThemeId: string; simple: SimpleTheme };

const blank = (): SimpleTheme => ({
    light: { background: "#fcfcfc", text: "#111111", surface: "#ffffff", muted: "#555555", accent: "#000000", border: "#dddddd", headerBg: "#fcfcfc", headerText: "#111111" },
    dark: { background: "#111111", text: "#f2f2f2", surface: "#1b1b1b", muted: "#aaaaaa", accent: "#ffffff", border: "#333333", headerBg: "#111111", headerText: "#f2f2f2" },
    headingFont: "font-inter",
    bodyFont: "font-inter",
    spacing: 0.75,
});

const Swatch = ({ colors }: { colors: SimpleColors }) => (
    <span className="inline-flex overflow-hidden rounded border" aria-hidden="true">
        {[colors.headerBg, colors.background, colors.surface, colors.accent, colors.text].map((c, i) => (
            <span key={i} style={{ background: c, width: 18, height: 22, display: "inline-block" }} />
        ))}
    </span>
);

function ColourBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
    return (
        <div className="flex items-center gap-2">
            <input type="color" aria-label={label} value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"} onChange={(e) => onChange(e.target.value)} className="h-8 w-10 cursor-pointer rounded border p-0" />
            <Input aria-label={`${label} (hex)`} className="h-8 w-28 font-mono text-xs" value={value} onChange={(e) => onChange(e.target.value.trim())} />
            <span className="text-sm">{label}</span>
        </div>
    );
}

/** A little sample so a theme can be judged before it is saved. */
function Preview({ colors, heading, body }: { colors: SimpleColors; heading: string; body: string }) {
    return (
        <div className="overflow-hidden rounded-md border" style={{ background: colors.background, color: colors.text, borderColor: colors.border }}>
            <div className={`px-3 py-2 text-sm ${body}`} style={{ background: colors.headerBg, color: colors.headerText }}>
                Menu bar
            </div>
            <div className="space-y-2 p-3">
                <p className={`text-xl font-semibold ${heading}`}>A heading</p>
                <p className={`text-sm ${body}`}>
                    Body text sits here, with <span style={{ color: colors.accent, textDecoration: "underline" }}>a link</span> and{" "}
                    <span style={{ color: colors.muted }}>quieter words</span>.
                </p>
                <div className="rounded p-2 text-sm" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                    <span className={body}>A card or panel</span>
                </div>
                <span className={`inline-block rounded px-3 py-1 text-sm ${body}`} style={{ background: colors.accent, color: /^#(?:[0-9a-f]{6})$/i.test(colors.accent) && parseInt(colors.accent.slice(1), 16) > 0x808080 ? "#000" : "#fff" }}>
                    A button
                </span>
            </div>
        </div>
    );
}

/**
 * Themes for Isle Courseware: colours and fonts for light and dark, shared by the whole site, by
 * brands, and by individual products. The ready-made themes are one click away.
 */
export default function ThemesPage() {
    const { toast } = useToast();
    const fetch = useGraphQLFetch();
    const [themes, setThemes] = useState<ThemeRow[]>([]);
    const [siteThemeId, setSiteThemeId] = useState("classic");
    const [brandThemes, setBrandThemes] = useState<Record<string, string>>({});
    const [presets, setPresets] = useState<ThemePreset[]>([]);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [busy, setBusy] = useState(false);
    const [newBrand, setNewBrand] = useState("");
    const { products } = useProducts(1, 100, ["COURSE", "DOWNLOAD"]);
    const editorRef = useRef<HTMLElement | null>(null);

    // The editor opens below the list; bring it into view when it is opened.
    const editing = draft ? `${draft.themeId ?? "new"}` : "";
    useEffect(() => {
        if (editing) editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, [editing]);

    const run = useCallback(async (query: string, variables: Record<string, unknown> = {}) => fetch.setPayload({ query, variables }).build().exec(), [fetch]);
    const fail = useCallback((err: any) => toast({ title: TOAST_TITLE_ERROR, description: err.message, variant: "destructive" }), [toast]);

    const load = useCallback(async () => {
        try {
            const response = await run(`query {
                themes: getThemes { system { themeId name theme { colors typography } } custom { themeId name theme { colors typography } } }
                brands: getBrandThemes
                presets: getThemePresets
            }`);
            const rows: ThemeRow[] = [
                ...(response.themes?.custom ?? []).map((t: any) => ({ ...t, builtin: false })),
                ...(response.themes?.system ?? []).map((t: any) => ({ ...t, builtin: true })),
            ];
            setThemes(rows);
            setSiteThemeId(response.brands?.siteThemeId ?? "classic");
            setBrandThemes(response.brands?.brandThemes ?? {});
            setPresets(response.presets ?? []);
        } catch (err: any) {
            fail(err);
        }
    }, [run, fail]);

    useEffect(() => {
        void load();
    }, [load]);

    const act = async (job: () => Promise<void>, done?: string) => {
        setBusy(true);
        try {
            await job();
            if (done) toast({ title: TOAST_TITLE_SUCCESS, description: done });
            await load();
        } catch (err: any) {
            fail(err);
        } finally {
            setBusy(false);
        }
    };

    const usedBy = (themeId: string) => [
        ...(siteThemeId === themeId ? ["whole site"] : []),
        ...Object.entries(brandThemes).filter(([, id]) => id === themeId).map(([b]) => b),
    ];

    const brandNames = useMemo(
        () => Array.from(new Set([...Object.keys(brandThemes), ...products.map((p: any) => p.brand).filter(Boolean)])).sort() as string[],
        [brandThemes, products],
    );

    const startNew = (preset?: ThemePreset) =>
        setDraft({ name: preset?.name ?? "", baseThemeId: "classic", simple: JSON.parse(JSON.stringify(preset?.theme ?? blank())) });
    const startEdit = (t: ThemeRow) => setDraft({ themeId: t.themeId, name: t.name, baseThemeId: t.themeId, simple: simpleFromTheme(t.theme) });
    const startCopy = (t: ThemeRow) => setDraft({ name: `${t.name} (copy)`, baseThemeId: t.themeId, simple: simpleFromTheme(t.theme) });

    const save = () =>
        act(async () => {
            if (!draft) return;
            if (draft.themeId) {
                await run(`mutation ($id: String!, $simple: JSONObject!) { t: updateSimpleTheme(themeId: $id, simple: $simple) { themeId } }`, { id: draft.themeId, simple: draft.simple });
                if (themes.find((t) => t.themeId === draft.themeId)?.name !== draft.name) {
                    await run(`mutation ($id: String!, $name: String!) { t: renameTheme(themeId: $id, name: $name) { themeId } }`, { id: draft.themeId, name: draft.name });
                }
            } else {
                await run(`mutation ($name: String!, $base: String, $simple: JSONObject!) { t: createTheme(name: $name, baseThemeId: $base, simple: $simple) { themeId } }`, { name: draft.name, base: draft.baseThemeId, simple: draft.simple });
            }
            setDraft(null);
        }, "Theme saved.");

    const missingPresets = presets.filter((p) => !themes.some((t) => t.name === p.name));
    const setColour = (mode: "light" | "dark", key: keyof SimpleColors, value: string) =>
        setDraft((d) => (d ? { ...d, simple: { ...d.simple, [mode]: { ...d.simple[mode], [key]: value } } } : d));

    return (
        <DashboardContent breadcrumbs={[{ label: "Themes", href: "#" }]} permissions={[permissions.manageSite]}>
            <div className="space-y-8" data-testid="themes-page">
                <div>
                    <h1 className="text-3xl font-semibold">Themes</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        A theme is the colours and fonts of the site, for light and dark. One theme is used across the whole site;
                        a <b>brand</b> can use another, and a single <b>product</b> can use its own (Product → Manage → Kind).
                    </p>
                </div>

                {missingPresets.length > 0 && (
                    <section className="rounded-md border p-4" data-testid="theme-presets">
                        <h2 className="text-base font-semibold">Ready-made themes</h2>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Not added yet: {missingPresets.map((p) => p.name).join(", ")}.
                        </p>
                        <Button className="mt-3" disabled={busy} onClick={() => void act(async () => { const r = await run(`mutation { r: addPresetThemes }`); toast({ title: TOAST_TITLE_SUCCESS, description: `Added ${r.r?.created?.length ?? 0} themes${r.r?.brandsAssigned?.length ? `, and gave ${r.r.brandsAssigned.join(", ")} their themes` : ""}.` }); })}>
                            Add the ready-made themes
                        </Button>
                    </section>
                )}

                <section className="space-y-2">
                    <h2 className="text-base font-semibold">Site theme</h2>
                    <div className="flex flex-wrap items-center gap-2">
                        <select aria-label="Site theme" className="h-9 rounded border border-black bg-white px-2" value={siteThemeId} disabled={busy} onChange={(e) => void act(async () => { await run(`mutation ($id: String!) { t: switchTheme(themeId: $id) { themeId } }`, { id: e.target.value }); }, "Site theme changed.")}>
                            {themes.map((t) => (
                                <option key={t.themeId} value={t.themeId}>{t.name}{t.builtin ? " (built in)" : ""}</option>
                            ))}
                        </select>
                        <span className="text-sm text-muted-foreground">Used on every page that does not have a brand or product theme.</span>
                    </div>
                </section>

                <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-base font-semibold">Your themes</h2>
                        <Button size="sm" onClick={() => startNew()} disabled={busy}><Plus className="mr-1 h-4 w-4" />New theme</Button>
                    </div>
                    <ul className="divide-y rounded-md border">
                        {themes.map((t) => {
                            const used = usedBy(t.themeId);
                            const simple = t.theme?.colors ? simpleFromTheme(t.theme) : null;
                            return (
                                <li key={t.themeId} className="flex flex-wrap items-center gap-3 p-3">
                                    {simple && <Swatch colors={simple.light} />}
                                    {simple && <Swatch colors={simple.dark} />}
                                    <span className="min-w-[12rem] flex-1">
                                        <span className="font-medium">{t.name}</span>
                                        {t.builtin && <span className="ml-2 rounded border px-1.5 text-xs">built in</span>}
                                        {used.length > 0 && <span className="block text-xs text-muted-foreground">used by {used.join(", ")}</span>}
                                    </span>
                                    {!t.builtin && <Button size="sm" variant="outline" onClick={() => startEdit(t)} disabled={busy}><Pencil className="mr-1 h-4 w-4" />Edit</Button>}
                                    <Button size="sm" variant="outline" onClick={() => startCopy(t)} disabled={busy}><Copy className="mr-1 h-4 w-4" />Copy</Button>
                                    {!t.builtin && (
                                        <Button size="icon" variant="ghost" aria-label={`Remove ${t.name}`} disabled={busy || used.length > 0} title={used.length ? "In use" : "Remove"} onClick={() => window.confirm(`Remove the theme "${t.name}"?`) && void act(async () => { await run(`mutation ($id: String!) { r: deleteTheme(themeId: $id) }`, { id: t.themeId }); }, "Theme removed.")}>
                                            <Trash2 className="h-4 w-4" />
                                        </Button>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </section>

                {draft && (
                    <section ref={editorRef} className="scroll-mt-4 space-y-4 rounded-md border p-4" data-testid="theme-editor">
                        <h2 className="text-xl font-semibold">{draft.themeId ? "Edit theme" : "New theme"}</h2>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-1">
                                <Label htmlFor="theme-name">Name</Label>
                                <Input id="theme-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                            </div>
                            {!draft.themeId && presets.length > 0 && (
                                <div className="space-y-1">
                                    <Label htmlFor="theme-start">Start from</Label>
                                    <select id="theme-start" className="h-9 w-full rounded border border-black bg-white px-2" value="" onChange={(e) => { const p = presets.find((x) => x.id === e.target.value); if (p) setDraft({ ...draft, name: draft.name || p.name, simple: JSON.parse(JSON.stringify(p.theme)) }); }}>
                                        <option value="">A preset…</option>
                                        {presets.map((p) => (<option key={p.id} value={p.id}>{p.name}</option>))}
                                    </select>
                                </div>
                            )}
                        </div>
                        <div className="grid gap-6 lg:grid-cols-2">
                            {(["light", "dark"] as const).map((mode) => (
                                <div key={mode} className="space-y-2">
                                    <h3 className="font-semibold">{mode === "light" ? "Light mode" : "Dark mode"}</h3>
                                    {COLOUR_FIELDS.map((f) => (
                                        <ColourBox key={f.key} label={f.label} value={draft.simple[mode][f.key]} onChange={(v) => setColour(mode, f.key, v)} />
                                    ))}
                                    <Preview colors={draft.simple[mode]} heading={draft.simple.headingFont} body={draft.simple.bodyFont} />
                                </div>
                            ))}
                        </div>
                        <div className="grid gap-4 sm:grid-cols-2">
                            {(["headingFont", "bodyFont"] as const).map((key) => (
                                <div key={key} className="space-y-1">
                                    <Label htmlFor={`theme-${key}`}>{key === "headingFont" ? "Heading font" : "Body font"}</Label>
                                    <select id={`theme-${key}`} className="h-9 w-full rounded border border-black bg-white px-2" value={draft.simple[key]} onChange={(e) => setDraft({ ...draft, simple: { ...draft.simple, [key]: e.target.value } })}>
                                        {FONT_GROUPS.map(([group, options]) => (
                                            <optgroup key={group} label={group}>
                                                {options.map((o) => (<option key={o.value} value={o.value}>{o.label}</option>))}
                                            </optgroup>
                                        ))}
                                    </select>
                                </div>
                            ))}
                        </div>
                        <div className="space-y-1">
                            <Label htmlFor="theme-spacing">Spacing</Label>
                            <select id="theme-spacing" className="h-9 w-full rounded border border-black bg-white px-2 sm:w-64" value={String(draft.simple.spacing ?? 1)} onChange={(e) => setDraft({ ...draft, simple: { ...draft.simple, spacing: Number(e.target.value) } })}>
                                {SPACING_CHOICES.map((o) => (<option key={o.value} value={String(o.value)}>{o.label}</option>))}
                            </select>
                            <p className="text-xs text-muted-foreground">The gaps between sections, titles and content (Products, My Content and the product editor).</p>
                        </div>
                        <div className="grid gap-4 sm:grid-cols-3">
                            <div className="space-y-1">
                                <Label htmlFor="theme-brand-label">Brand name (for the back link)</Label>
                                <Input id="theme-brand-label" placeholder="Example Music" value={draft.simple.brandLabel ?? ""} onChange={(e) => setDraft({ ...draft, simple: { ...draft.simple, brandLabel: e.target.value } })} />
                            </div>
                            <div className="space-y-1">
                                <Label htmlFor="theme-brand-url">Brand website address</Label>
                                <Input id="theme-brand-url" placeholder="https://www.example.com/brand" value={draft.simple.brandUrl ?? ""} onChange={(e) => setDraft({ ...draft, simple: { ...draft.simple, brandUrl: e.target.value.trim() } })} />
                            </div>
                            <div className="space-y-1">
                                <Label htmlFor="theme-brand-logo">Brand logo (picture address)</Label>
                                <Input id="theme-brand-logo" placeholder="https://…/logo.png" value={draft.simple.brandLogo ?? ""} onChange={(e) => setDraft({ ...draft, simple: { ...draft.simple, brandLogo: e.target.value.trim() } })} />
                            </div>
                            <p className="text-xs text-muted-foreground sm:col-span-3">
                                With a website address, the product page and checkout of anything in this theme get a bar at the top, in the menu colours, with the logo and “← Back to {draft.simple.brandLabel || "the main site"}”.
                            </p>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            The rest of the theme (button shapes, spacing, text sizes) is kept from the theme it started as.
                            For finer control, the page editor still has the full theme editor.
                        </p>
                        <div className="flex gap-2">
                            <Button disabled={busy || !draft.name.trim()} onClick={() => void save()}>Save theme</Button>
                            <Button variant="outline" onClick={() => setDraft(null)}>Cancel</Button>
                        </div>
                    </section>
                )}

                <section className="space-y-3">
                    <h2 className="text-base font-semibold">Brands</h2>
                    <p className="text-sm text-muted-foreground">
                        Every product with this brand (Product → Manage → Kind → Brand) is shown in the brand's theme, unless the product
                        has a theme of its own.
                    </p>
                    <table className="w-full text-sm">
                        <tbody className="divide-y">
                            {brandNames.length === 0 && <tr><td className="py-2 text-muted-foreground">No brands yet. Give a product a brand, or add one below.</td></tr>}
                            {brandNames.map((brand) => (
                                <tr key={brand}>
                                    <td className="py-2 pr-3 font-medium">{brand}</td>
                                    <td className="py-2">
                                        <select aria-label={`Theme for ${brand}`} className="h-8 rounded border border-black bg-white px-2" value={brandThemes[brand] ?? ""} disabled={busy} onChange={(e) => {
                                            const next = { ...brandThemes };
                                            if (e.target.value) next[brand] = e.target.value; else delete next[brand];
                                            void act(async () => { await run(`mutation ($m: JSONObject!) { r: setBrandThemes(brandThemes: $m) }`, { m: next }); }, `Saved the theme for ${brand}.`);
                                        }}>
                                            <option value="">Site theme</option>
                                            {themes.map((t) => (<option key={t.themeId} value={t.themeId}>{t.name}</option>))}
                                        </select>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); const b = newBrand.trim(); if (!b) return; setNewBrand(""); void act(async () => { await run(`mutation ($m: JSONObject!) { r: setBrandThemes(brandThemes: $m) }`, { m: { ...brandThemes, [b]: siteThemeId } }); }, `Added the brand ${b}.`); }}>
                        <Input aria-label="New brand" className="h-8 w-52" placeholder="Add a brand name" value={newBrand} onChange={(e) => setNewBrand(e.target.value)} />
                        <Button size="sm" variant="outline" type="submit" disabled={busy || !newBrand.trim()}>Add</Button>
                    </form>
                </section>
            </div>
        </DashboardContent>
    );
}
