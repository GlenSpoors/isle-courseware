"use client";

import { DATE_LOCALE } from "@courselit/utils";
import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Copy, RefreshCw } from "lucide-react";
import DashboardContent from "@components/admin/dashboard-content";
import { Button } from "@/components/ui/button";
import { useToast } from "@courselit/components-library";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import { TOAST_TITLE_ERROR, TOAST_TITLE_SUCCESS } from "@ui-config/strings";
import { EventList, MonthCalendar, type EventRow } from "./month";
import SiteEvents from "./site-events";

const dayKey = (iso: string) =>
    new Date(iso).toLocaleDateString(DATE_LOCALE, {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
    });

const groupByDay = (events: EventRow[]) => {
    const groups: [string, EventRow[]][] = [];
    for (const event of events) {
        const key = dayKey(event.start);
        const last = groups[groups.length - 1];
        if (last && last[0] === key) last[1].push(event);
        else groups.push([key, [event]]);
    }
    return groups;
};

/**
 * A month calendar of live sessions and activity due dates across a person's courses, and a
 * private link to put them into their own calendar app.
 */
export default function CalendarPage() {
    const { toast } = useToast();
    const fetch = useGraphQLFetch();
    const [events, setEvents] = useState<EventRow[]>([]);
    const [feed, setFeed] = useState("");
    const [loaded, setLoaded] = useState(false);

    const load = useCallback(async () => {
        try {
            const response = await fetch
                .setPayload({ query: `query { c: getMyCalendar }` })
                .build()
                .exec();
            setEvents(response?.c?.events ?? []);
            setFeed(response?.c?.feedUrl ?? "");
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        } finally {
            setLoaded(true);
        }
    }, [fetch, toast]);

    useEffect(() => {
        void load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const reset = async () => {
        if (
            !window.confirm(
                "Make a new link? The old one stops working, so any calendar using it must be given the new one.",
            )
        )
            return;
        try {
            const response = await fetch
                .setPayload({ query: `mutation { c: resetMyCalendarLink }` })
                .build()
                .exec();
            setFeed(response?.c?.feedUrl ?? "");
            toast({
                title: TOAST_TITLE_SUCCESS,
                description: "New calendar link made.",
            });
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        }
    };

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(feed);
            toast({ title: TOAST_TITLE_SUCCESS, description: "Link copied." });
        } catch {
            toast({
                title: TOAST_TITLE_ERROR,
                description: "Could not copy. Select the link and copy it.",
                variant: "destructive",
            });
        }
    };

    const webcal = feed.replace(/^https?:/, "webcal:");
    // Google's own servers fetch a subscribed calendar, so it cannot reach a copy that runs only on this computer.
    const online =
        /^https:\/\//.test(feed) &&
        !/^https:\/\/(localhost|127\.|10\.|192\.168\.|[^/]*\.local)/.test(feed);
    const google = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;
    // From yesterday on, for the list under the month.
    const coming = events
        .filter(
            (e) => new Date(e.end).getTime() > Date.now() - 24 * 60 * 60 * 1000,
        )
        .slice(0, 20);

    return (
        <DashboardContent breadcrumbs={[{ label: "My Calendar", href: "#" }]}>
            <div className="space-y-6" data-testid="my-calendar">
                <div>
                    <h1 className="flex items-center gap-2 text-3xl font-semibold">
                        <CalendarDays className="h-7 w-7" />
                        My Calendar
                    </h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Live sessions and due dates for the courses you are in,
                        teach or manage.
                    </p>
                </div>

                {!loaded && (
                    <p className="text-sm text-muted-foreground">Loading…</p>
                )}
                <MonthCalendar events={events} />

                <SiteEvents onChange={() => void load()} />

                <section className="space-y-2">
                    <h2 className="text-base font-semibold">Coming up</h2>
                    {loaded && coming.length === 0 && (
                        <p className="text-sm text-muted-foreground">
                            Nothing scheduled in your courses. Live sessions and
                            activity due dates appear here by themselves.
                        </p>
                    )}
                    {groupByDay(coming).map(([day, rows]) => (
                        <div key={day} className="space-y-1">
                            <h3 className="text-sm font-semibold">{day}</h3>
                            <EventList events={rows} />
                        </div>
                    ))}
                </section>

                <section
                    className="space-y-2 rounded-md border p-4"
                    data-testid="calendar-subscribe"
                >
                    <h2 className="text-base font-semibold">
                        Put it in your own calendar
                    </h2>
                    <p className="text-sm text-muted-foreground">
                        Subscribe once and new sessions and due dates appear by
                        themselves (Google can take several hours to pick up a
                        change). Anyone who has the link can see your events, so
                        keep it to yourself.
                    </p>
                    {feed && !online && (
                        <p
                            className="rounded border border-amber-600 p-2 text-sm"
                            data-testid="calendar-offline"
                        >
                            This site is running on this computer only, so
                            Google Calendar cannot fetch the link: subscribing
                            will work once the site is online. Until then, use{" "}
                            <strong>Add to Google Calendar</strong> beside an
                            event, or download the file and import it.
                        </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                        {online && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                asChild
                            >
                                <a
                                    href={google}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    Subscribe in Google Calendar
                                </a>
                            </Button>
                        )}
                        {feed && (
                            <>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    asChild
                                >
                                    <a href={webcal}>
                                        Subscribe in Apple or Outlook
                                    </a>
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    asChild
                                >
                                    <a
                                        href={feed.replace(
                                            /^https?:\/\/[^/]+/,
                                            "",
                                        )}
                                        download="calendar.ics"
                                    >
                                        Download the file (.ics)
                                    </a>
                                </Button>
                            </>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <input
                            readOnly
                            aria-label="Calendar link"
                            value={feed}
                            className="h-9 min-w-0 flex-1 rounded border border-black px-2 text-sm"
                            onFocus={(event) => event.target.select()}
                        />
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void copy()}
                            disabled={!feed}
                        >
                            <Copy className="mr-1 h-4 w-4" />
                            Copy
                        </Button>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => void reset()}
                            disabled={!feed}
                        >
                            <RefreshCw className="mr-1 h-4 w-4" />
                            Make a new link
                        </Button>
                    </div>
                </section>
            </div>
        </DashboardContent>
    );
}
