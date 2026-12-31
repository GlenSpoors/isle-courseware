"use client";

import { DATE_LOCALE } from "@courselit/utils";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export type EventRow = {
    uid: string;
    kind: "live" | "due" | "event";
    title: string;
    courseTitle: string;
    start: string;
    end: string;
    url: string;
    where?: string;
};

const stamp = (iso: string) =>
    new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, "");

/** A link that opens Google Calendar with this one event filled in, ready to save. Works from any computer. */
export const googleEventLink = (e: EventRow) =>
    `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(e.title)}&dates=${stamp(e.start)}/${stamp(e.end)}&details=${encodeURIComponent(`${e.courseTitle}\n${e.url}`)}${e.where ? `&location=${encodeURIComponent(e.where)}` : ""}`;

// The day as the person's own computer sees it.
const dayOf = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const time = (iso: string) =>
    new Date(iso).toLocaleTimeString(DATE_LOCALE, {
        hour: "numeric",
        minute: "2-digit",
    });
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** A month at a glance (weeks start on Monday), with the chosen day's events underneath. */
export function MonthCalendar({ events }: { events: EventRow[] }) {
    const today = new Date();
    const [month, setMonth] = useState(
        new Date(today.getFullYear(), today.getMonth(), 1),
    );
    const [picked, setPicked] = useState(dayOf(today));

    const byDay = new Map<string, EventRow[]>();
    for (const event of events) {
        const key = dayOf(new Date(event.start));
        byDay.set(key, [...(byDay.get(key) ?? []), event]);
    }
    const lead = (month.getDay() + 6) % 7;
    const days = new Date(
        month.getFullYear(),
        month.getMonth() + 1,
        0,
    ).getDate();
    const cells = Math.ceil((lead + days) / 7) * 7;
    const dates = Array.from(
        { length: cells },
        (_, i) => new Date(month.getFullYear(), month.getMonth(), i - lead + 1),
    );
    const move = (by: number) =>
        setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
    const chosen = byDay.get(picked) ?? [];
    const chosenDate = dates.find((d) => dayOf(d) === picked);

    return (
        <section className="space-y-2" data-testid="month-calendar">
            <div className="flex flex-wrap items-center gap-2">
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => move(-1)}
                    aria-label="Month before"
                >
                    <ChevronLeft className="h-4 w-4" />
                </Button>
                <h2
                    className="min-w-44 text-center text-lg font-semibold"
                    data-testid="month-name"
                >
                    {month.toLocaleDateString(DATE_LOCALE, {
                        month: "long",
                        year: "numeric",
                    })}
                </h2>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => move(1)}
                    aria-label="Month after"
                >
                    <ChevronRight className="h-4 w-4" />
                </Button>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                        setMonth(
                            new Date(today.getFullYear(), today.getMonth(), 1),
                        );
                        setPicked(dayOf(today));
                    }}
                >
                    Today
                </Button>
            </div>
            <div
                className="grid grid-cols-7 overflow-hidden rounded-md border text-sm"
                role="group"
                aria-label="Days of the month"
            >
                {WEEKDAYS.map((d) => (
                    <div
                        key={d}
                        className="border-b p-1 text-center text-xs font-semibold text-muted-foreground"
                    >
                        {d}
                    </div>
                ))}
                {dates.map((date) => {
                    const key = dayOf(date);
                    const rows = byDay.get(key) ?? [];
                    const inMonth = date.getMonth() === month.getMonth();
                    return (
                        <button
                            type="button"
                            key={key}
                            data-day={`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`}
                            aria-pressed={key === picked}
                            aria-label={`${date.toLocaleDateString(DATE_LOCALE, { day: "numeric", month: "long" })}${rows.length ? `, ${rows.length} event${rows.length > 1 ? "s" : ""}` : ""}`}
                            onClick={() => setPicked(key)}
                            className={`flex min-h-14 min-w-0 flex-col items-stretch gap-0.5 border-b border-r p-1 text-left align-top sm:min-h-24 ${inMonth ? "" : "opacity-40"} ${key === picked ? "ring-2 ring-inset ring-current" : ""}`}
                        >
                            <span
                                className={`self-start rounded-full px-1.5 text-xs ${key === dayOf(today) ? "bg-black font-bold text-white" : ""}`}
                            >
                                {date.getDate()}
                            </span>
                            {rows.slice(0, 3).map((e) => (
                                <span
                                    key={e.uid}
                                    className={`hidden truncate rounded px-1 text-xs sm:block ${e.kind === "live" ? "bg-teal-700 text-white" : e.kind === "event" ? "bg-violet-700 text-white" : "bg-amber-200 text-black"}`}
                                    title={`${e.title} · ${e.courseTitle}`}
                                >
                                    {time(e.start)} {e.title}
                                </span>
                            ))}
                            {rows.length > 3 && (
                                <span className="hidden text-xs sm:block">
                                    +{rows.length - 3} more
                                </span>
                            )}
                            {rows.length > 0 && (
                                <span className="flex justify-center gap-0.5 sm:hidden">
                                    {rows.slice(0, 4).map((e) => (
                                        <span
                                            key={e.uid}
                                            className={`h-1.5 w-1.5 rounded-full ${e.kind === "live" ? "bg-teal-700" : e.kind === "event" ? "bg-violet-700" : "bg-amber-500"}`}
                                        />
                                    ))}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
            <p className="text-xs text-muted-foreground">
                <span className="mr-1 inline-block h-2 w-2 rounded-full bg-teal-700" />{" "}
                live session
                <span className="ml-3 mr-1 inline-block h-2 w-2 rounded-full bg-violet-700" />{" "}
                event
                <span className="ml-3 mr-1 inline-block h-2 w-2 rounded-full bg-amber-500" />{" "}
                due date
            </p>
            <div className="space-y-1" data-testid="day-events">
                <h3 className="text-sm font-semibold">
                    {(chosenDate ?? today).toLocaleDateString(DATE_LOCALE, {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                    })}
                </h3>
                {chosen.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                        Nothing on this day.
                    </p>
                )}
                {chosen.length > 0 && <EventList events={chosen} />}
            </div>
        </section>
    );
}

export function EventList({ events }: { events: EventRow[] }) {
    return (
        <ul className="divide-y rounded-md border">
            {events.map((event) => (
                <li
                    key={event.uid}
                    className="flex flex-wrap items-center gap-3 p-3 text-sm"
                    data-testid="event"
                >
                    <span className="shrink-0 font-mono text-xs text-muted-foreground sm:w-24">
                        {time(event.start)}
                    </span>
                    {/* On a phone the name takes its own line, above the time. */}
                    <span className="order-first w-full min-w-0 sm:order-none sm:w-auto sm:flex-1">
                        {/* Course items open on this site; an event's link goes wherever it points (tickets, say). */}
                        {event.kind === "event" ? (
                            event.url ? (
                                <a className="font-medium hover:underline" href={event.url} target="_blank" rel="noopener noreferrer">
                                    {event.title}
                                </a>
                            ) : (
                                <span className="font-medium">{event.title}</span>
                            )
                        ) : (
                            <a
                                className="font-medium hover:underline"
                                href={event.url.replace(/^https?:\/\/[^/]+/, "")}
                            >
                                {event.title}
                            </a>
                        )}
                        <span className="ml-2 text-xs text-muted-foreground" data-testid="event-from">
                            {event.kind === "event" ? `From: ${event.courseTitle}` : event.courseTitle}
                        </span>
                    </span>
                    <span className="rounded border px-1.5 text-xs">
                        {event.kind === "live" ? "Live session" : event.kind === "event" ? "Event" : "Due"}
                    </span>
                    <a
                        className="inline-flex min-h-6 items-center text-xs underline"
                        href={googleEventLink(event)}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        Add to Google Calendar
                    </a>
                </li>
            ))}
        </ul>
    );
}
