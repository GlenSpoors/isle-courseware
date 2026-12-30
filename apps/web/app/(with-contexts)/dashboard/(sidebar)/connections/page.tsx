"use client";

import { useCallback, useEffect, useState } from "react";
import DashboardContent from "@components/admin/dashboard-content";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@courselit/components-library";
import { UIConstants } from "@courselit/common-models";
import { TOAST_TITLE_ERROR, TOAST_TITLE_SUCCESS } from "@ui-config/strings";
import MenuFile from "./menu-file";

type Calendar = { name: string; url: string };
type MenuLink = { label: string; url: string; who: string; people: string };

const { permissions } = UIConstants;
const select = "h-9 rounded-md border bg-background px-2 text-sm";
const swap = <T,>(list: T[], at: number, change: Partial<T>) => list.map((x, i) => (i === at ? { ...x, ...change } : x));

async function ask(body?: unknown) {
    const response = await fetch(
        "/api/connections",
        body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined,
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || "Something went wrong.");
    return data;
}

/** Connections: what this site shows from elsewhere. Calendars, links in its menus, and another website's menu and footer. */
export default function ConnectionsPage() {
    const { toast } = useToast();
    const [calendars, setCalendars] = useState<Calendar[]>([]);
    const [links, setLinks] = useState<MenuLink[]>([]);
    const [saved, setSaved] = useState("");
    const [ready, setReady] = useState(false);
    const [busy, setBusy] = useState(false);
    const now = JSON.stringify({ calendars, links });

    const run = useCallback(
        async (work: () => Promise<string | void>) => {
            setBusy(true);
            try {
                const said = await work();
                if (said) toast({ title: TOAST_TITLE_SUCCESS, description: said });
            } catch (e: any) {
                toast({ title: TOAST_TITLE_ERROR, description: e.message, variant: "destructive" });
            } finally {
                setBusy(false);
            }
        },
        [toast],
    );

    const show = (data: any) => {
        const next = {
            calendars: data.calendars.map((c: any) => ({ name: c.name, url: c.url })),
            links: data.links.map((l: any) => ({ label: l.label, url: l.url, who: l.who, people: (l.people || []).join(", ") })),
        };
        setCalendars(next.calendars);
        setLinks(next.links);
        setSaved(JSON.stringify(next));
        setReady(true);
    };

    useEffect(() => {
        void run(async () => show(await ask()));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <DashboardContent breadcrumbs={[{ label: "Connections", href: "#" }]} permissions={[permissions.manageSite]}>
            <div className="max-w-4xl space-y-6" data-testid="connections">
                <h1 className="text-4xl font-semibold">Connections</h1>
                <form
                    className="space-y-6"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void run(async () => {
                            show(await ask({ action: "save", calendars, links }));
                            return "Saved. Menus change when a page is next opened.";
                        });
                    }}
                >
                    <section className="space-y-2">
                        <h2 className="text-xl font-semibold">Calendars from elsewhere</h2>
                        <p className="text-sm text-muted-foreground">
                            Their events show in everyone&apos;s My Calendar, and in its calendar link, beside this site&apos;s own. Use a
                            calendar&apos;s public address (often ending in .ics).
                        </p>
                        {calendars.map((c, i) => (
                            <div key={i} className="flex flex-wrap items-center gap-2" data-testid="calendar-row">
                                <Input className="w-44" aria-label="Calendar name" placeholder="Name" value={c.name} onChange={(e) => setCalendars(swap(calendars, i, { name: e.target.value }))} />
                                <Input className="min-w-[14rem] flex-1" aria-label="Calendar address" placeholder="https://example.com/events.ics" value={c.url} onChange={(e) => setCalendars(swap(calendars, i, { url: e.target.value }))} />
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={busy || !c.url.trim()}
                                    onClick={() =>
                                        void run(async () => {
                                            const { events } = await ask({ action: "try", url: c.url });
                                            return events ? `It works: ${events} ${events === 1 ? "event" : "events"} in the coming year.` : "It works, but has no events in the coming year.";
                                        })
                                    }
                                >
                                    Try it
                                </Button>
                                <Button type="button" size="sm" variant="outline" onClick={() => setCalendars(calendars.filter((_, j) => j !== i))}>
                                    Remove
                                </Button>
                            </div>
                        ))}
                        {calendars.length < 5 && (
                            <Button type="button" size="sm" variant="outline" disabled={!ready} onClick={() => setCalendars([...calendars, { name: "", url: "" }])}>
                                Add a calendar
                            </Button>
                        )}
                    </section>

                    <section className="space-y-2">
                        <h2 className="text-xl font-semibold">Links in the menus</h2>
                        <p className="text-sm text-muted-foreground">
                            Added to the menu under a signed-in person&apos;s picture and to the side menu here. A link only shows or hides:
                            the page it leads to must do its own checking of who may come in.
                        </p>
                        {links.map((l, i) => (
                            <div key={i} className="flex flex-wrap items-center gap-2" data-testid="link-row">
                                <Input className="w-44" aria-label="Link words" placeholder="Words to show" value={l.label} onChange={(e) => setLinks(swap(links, i, { label: e.target.value }))} />
                                <Input className="min-w-[14rem] flex-1" aria-label="Link address" placeholder="https://example.com or /p/page" value={l.url} onChange={(e) => setLinks(swap(links, i, { url: e.target.value }))} />
                                <select className={select} aria-label="Who sees it" value={l.who} onChange={(e) => setLinks(swap(links, i, { who: e.target.value }))}>
                                    <option value="signedin">Everyone signed in</option>
                                    <option value="managers">People who manage the site</option>
                                    <option value="people">Only these people</option>
                                </select>
                                <Button type="button" size="sm" variant="outline" onClick={() => setLinks(links.filter((_, j) => j !== i))}>
                                    Remove
                                </Button>
                                {l.who === "people" && (
                                    <Input className="w-full" aria-label="Their email addresses" placeholder="Their email addresses, with commas between" value={l.people} onChange={(e) => setLinks(swap(links, i, { people: e.target.value }))} />
                                )}
                            </div>
                        ))}
                        {links.length < 20 && (
                            <Button type="button" size="sm" variant="outline" disabled={!ready} onClick={() => setLinks([...links, { label: "", url: "", who: "signedin", people: "" }])}>
                                Add a link
                            </Button>
                        )}
                    </section>

                    <Button type="submit" disabled={busy || !ready || now === saved}>
                        Save calendars and links
                    </Button>
                </form>
                <MenuFile />
            </div>
        </DashboardContent>
    );
}
