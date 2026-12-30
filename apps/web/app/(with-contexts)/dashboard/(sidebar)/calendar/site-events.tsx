"use client";

import { useCallback, useContext, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { FetchBuilder } from "@courselit/utils";
import { AddressContext } from "@components/contexts";
import { useToast } from "@courselit/components-library";

type Ev = {
    id?: string;
    title: string;
    start: string;
    end: string;
    allDay: boolean;
    tz: string;
    place: string;
    link: string;
    description: string;
    region: string;
    disciplines: string[];
    status: "published" | "draft" | "cancelled";
    visibility: Who;
    invites: string[];
    mine?: boolean;
};
type Who = "public" | "invited" | "personal";
const WHO: Record<Who, string> = {
    public: "Everyone (also on the websites)",
    invited: "Invited people only",
    personal: "Only me",
};

const blank = (visibility: Who): Ev => {
    const d = new Date(Date.now() + 7 * 86400000);
    const p = (n: number) => String(n).padStart(2, "0");
    return {
        title: "",
        start: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T19:00`,
        end: "",
        allDay: false,
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
        place: "",
        link: "",
        description: "",
        region: "",
        disciplines: [],
        status: "published",
        visibility,
        invites: [],
    };
};

/**
 * Events made on the Calendar page. People who manage settings choose who sees each one: everyone, invited people only (signed-in
 * people with one of the listed email addresses), or only themselves. Everyone else adds events only they see.
 */
export default function SiteEvents({ onChange }: { onChange?: () => void }) {
    const address = useContext(AddressContext);
    const { toast } = useToast();
    const [events, setEvents] = useState<Ev[] | null>(null);
    const [editing, setEditing] = useState<Ev | null>(null);
    const [allowed, setAllowed] = useState(true);
    const [manager, setManager] = useState(false);
    const [inviteText, setInviteText] = useState("");

    const call = useCallback(
        async (query: string, variables: Record<string, any> = {}) =>
            new FetchBuilder()
                .setUrl(`${address.backend}/api/graph`)
                .setPayload({ query, variables })
                .setIsGraphQLEndpoint(true)
                .build()
                .exec(),
        [address?.backend],
    );
    const load = useCallback(async () => {
        try {
            const r = await call(`query { e: getSiteEvents, m: canManageSiteEvents }`);
            setEvents(r.e || []);
            setManager(!!r.m);
        } catch {
            setAllowed(false);
        }
    }, [call]);
    useEffect(() => {
        void load();
    }, [load]);

    if (!allowed) return null;

    const save = async () => {
        if (!editing) return;
        try {
            const invites = editing.visibility === "invited" ? inviteText.split(/[\s,;]+/).filter(Boolean) : [];
            await call(`mutation($e: JSONObject!) { e: saveSiteEvent(event: $e) }`, { e: { ...editing, invites } });
            setEditing(null);
            await load();
            onChange?.();
        } catch (err: any) {
            toast({ title: "Could not save", description: err.message, variant: "destructive" });
        }
    };
    const remove = async (e: Ev) => {
        if (!confirm(e.visibility === "public" ? `Delete “${e.title}”? Websites that already copied it keep their copy until they are updated.` : `Delete “${e.title}”?`)) return;
        try {
            await call(`mutation($id: String!) { deleteSiteEvent(id: $id) }`, { id: e.id });
            await load();
            onChange?.();
        } catch (err: any) {
            toast({ title: "Could not delete", description: err.message, variant: "destructive" });
        }
    };
    const set = (patch: Partial<Ev>) => setEditing((cur) => (cur ? { ...cur, ...patch } : cur));
    const edit = (e: Ev) => {
        setEditing({ ...e, visibility: e.visibility || "public", invites: e.invites || [] });
        setInviteText((e.invites || []).join("\n"));
    };
    const day = (v: string) => v.slice(0, 10);

    return (
        <section className="space-y-2 rounded-md border p-4" data-testid="site-events">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold">{manager ? "Events" : "Your own events"}</h2>
                <Button size="sm" onClick={() => edit(blank(manager ? "public" : "personal"))} data-testid="event-add">
                    Add an event
                </Button>
            </div>
            {manager ? (
                <p className="text-sm text-muted-foreground">
                    Choose who sees each event. Events for everyone are in everyone&apos;s calendar.
                    Invited people see an event once they sign in with an address you list. &ldquo;Only me&rdquo; events are yours alone. Times are the event&apos;s own local time.
                </p>
            ) : (
                <p className="text-sm text-muted-foreground">
                    Add your own events to your calendar. Only you see them, here and in your calendar link below.
                </p>
            )}
            {editing && (
                <div className="space-y-2 rounded border p-3" data-testid="event-form">
                    {manager && (
                        <label className="block text-sm">Who sees it
                            <select className="mt-1 w-full rounded border p-1" value={editing.visibility} onChange={(e) => set({ visibility: e.target.value as Who })} data-testid="event-who">
                                {(Object.keys(WHO) as Who[]).map((k) => (
                                    <option key={k} value={k}>{WHO[k]}</option>
                                ))}
                            </select>
                        </label>
                    )}
                    {manager && editing.visibility === "invited" && (
                        <label className="block text-sm">Invited people&apos;s email addresses (one per line, or separated by commas)
                            <textarea className="mt-1 w-full rounded border p-1" rows={3} value={inviteText} onChange={(e) => setInviteText(e.target.value)} data-testid="event-invites" placeholder="name@example.com" />
                            <span className="text-xs text-muted-foreground">They see it in My Calendar once they sign in with one of these addresses. Nobody is emailed.</span>
                        </label>
                    )}
                    <label className="block text-sm">Title
                        <input className="mt-1 w-full rounded border p-1" value={editing.title} onChange={(e) => set({ title: e.target.value })} data-testid="event-title" />
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={editing.allDay} onChange={(e) => set({ allDay: e.target.checked, start: e.target.checked ? day(editing.start) : editing.start + "T19:00", end: e.target.checked ? day(editing.end) : editing.end ? editing.end + "T20:00" : "" })} />
                        All day
                    </label>
                    <div className="grid gap-2 sm:grid-cols-2">
                        <label className="block text-sm">Starts
                            <input className="mt-1 w-full rounded border p-1" type={editing.allDay ? "date" : "datetime-local"} value={editing.start} onChange={(e) => set({ start: e.target.value })} data-testid="event-start" />
                        </label>
                        <label className="block text-sm">Ends (optional)
                            <input className="mt-1 w-full rounded border p-1" type={editing.allDay ? "date" : "datetime-local"} value={editing.end} onChange={(e) => set({ end: e.target.value })} />
                        </label>
                    </div>
                    {!editing.allDay && (
                        <label className="block text-sm">Time zone
                            <input className="mt-1 w-full rounded border p-1" value={editing.tz} onChange={(e) => set({ tz: e.target.value.trim() })} placeholder="Europe/Paris" />
                        </label>
                    )}
                    <label className="block text-sm">Place
                        <input className="mt-1 w-full rounded border p-1" value={editing.place} onChange={(e) => set({ place: e.target.value })} placeholder="Venue and suburb, or empty if online" />
                    </label>
                    <label className="block text-sm">Link
                        <input className="mt-1 w-full rounded border p-1" value={editing.link} onChange={(e) => set({ link: e.target.value.trim() })} placeholder="https://… tickets, details or a meeting link" />
                    </label>
                    <label className="block text-sm">Description (plain text)
                        <textarea className="mt-1 w-full rounded border p-1" rows={4} value={editing.description} onChange={(e) => set({ description: e.target.value })} />
                    </label>
                    {editing.visibility === "public" && (<div className="grid gap-2 sm:grid-cols-2">
                        <label className="block text-sm">Region (optional)
                            <input className="mt-1 w-full rounded border p-1" value={editing.region} onChange={(e) => set({ region: e.target.value })} placeholder="Paris, France, Europe, Online" />
                        </label>
                        <label className="block text-sm">Topics (separated by commas)
                            <input className="mt-1 w-full rounded border p-1" value={editing.disciplines.join(", ")} onChange={(e) => set({ disciplines: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} />
                        </label>
                    </div>)}
                    <label className="block text-sm">Status
                        <select className="mt-1 w-full rounded border p-1" value={editing.status} onChange={(e) => set({ status: e.target.value as Ev["status"] })}>
                            <option value="published">Published</option>
                            <option value="draft">Draft (hidden everywhere)</option>
                            <option value="cancelled">{editing.visibility === "public" ? "Cancelled (shown struck through; calendars are told)" : "Cancelled (taken out of calendars)"}</option>
                        </select>
                    </label>
                    <div className="flex gap-2">
                        <Button size="sm" onClick={save} data-testid="event-save">Save</Button>
                        <Button size="sm" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
                    </div>
                </div>
            )}
            <ul className="space-y-1" data-testid="event-list">
                {(events ?? []).map((e) => (
                    <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded border px-2 py-1 text-sm">
                        <span>
                            <b>{e.title}</b> · {e.start.replace("T", " ")}{e.status !== "published" ? ` · ${e.status}` : ""}
                            {manager && e.visibility !== "public" && (
                                <span className="ml-2 rounded border px-1 text-xs" data-testid="event-who-tag">
                                    {e.visibility === "invited" ? `Invited only (${e.invites.length})` : "Only me"}
                                </span>
                            )}
                        </span>
                        <span className="flex gap-2">
                            <button type="button" className="underline" onClick={() => edit(e)}>Edit</button>
                            <button type="button" className="underline" onClick={() => remove(e)}>Delete</button>
                        </span>
                    </li>
                ))}
                {events && events.length === 0 && <li className="text-sm text-muted-foreground">No events yet.</li>}
            </ul>
        </section>
    );
}
