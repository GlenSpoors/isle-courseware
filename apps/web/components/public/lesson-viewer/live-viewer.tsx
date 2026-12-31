"use client";

import {
    DATE_LOCALE,
    currentOccurrence,
    describeRepeat,
} from "@courselit/utils";
import React, { useEffect, useState } from "react";
import { CalendarPlus, ExternalLink, PlayCircle, Video } from "lucide-react";
import type { LiveContent } from "@/lib/live";

const linkClass =
    "inline-flex items-center gap-2 rounded-md border border-black bg-white px-3 py-1.5 text-sm text-black hover:bg-neutral-200";

// Where Jitsi rooms are served from. Public meet.jit.si until the own server exists.
const JITSI_DOMAIN = process.env.NEXT_PUBLIC_JITSI_DOMAIN || "meet.jit.si";
// The room opens this long before the start.
const OPENS_EARLY_MINUTES = 15;

const stamp = (date: Date) =>
    date
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(/\.\d{3}/, "");

const icsText = (value: string) =>
    value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/[,;]/g, "\\$&");

function calendarLinks({
    title,
    start,
    end,
    where,
    notes,
}: {
    title: string;
    start: Date;
    end: Date;
    where: string;
    notes: string;
}) {
    const ics = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Isle Courseware//Live session//EN",
        "BEGIN:VEVENT",
        `UID:${stamp(start)}-${encodeURIComponent(title)}@isle`,
        `DTSTAMP:${stamp(new Date())}`,
        `DTSTART:${stamp(start)}`,
        `DTEND:${stamp(end)}`,
        `SUMMARY:${icsText(title)}`,
        where ? `LOCATION:${icsText(where)}` : "",
        notes ? `DESCRIPTION:${icsText(notes)}` : "",
        "END:VEVENT",
        "END:VCALENDAR",
    ]
        .filter(Boolean)
        .join("\r\n");
    const google = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${stamp(start)}/${stamp(end)}&details=${encodeURIComponent(notes)}&location=${encodeURIComponent(where)}`;
    return {
        ics: `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`,
        google,
    };
}

/**
 * A live session: when it is (in the viewer's time zone), a join link or a Jitsi
 * room that opens shortly before the start, add to calendar, and the recording after.
 */
export default function LiveViewer({
    content,
    title,
    lessonId,
}: {
    content: Partial<LiveContent>;
    title: string;
    lessonId: string;
}) {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 30000);
        return () => clearInterval(timer);
    }, []);

    // A repeating session shows the date in progress or next up (the last one when the series is over).
    const minutes = content?.durationMinutes ?? 60;
    const occurrence = content?.startsAt
        ? currentOccurrence(
              { ...content, durationMinutes: minutes } as any,
              now,
          )
        : null;
    const start = occurrence ? occurrence.start : null;
    const end = occurrence ? occurrence.end : null;
    const repeatText = describeRepeat(content as any);
    const mode = content?.mode ?? "link";

    const state =
        !start || !end
            ? "unscheduled"
            : now < start.getTime() - OPENS_EARLY_MINUTES * 60000
              ? "upcoming"
              : now <= end.getTime()
                ? "open"
                : "ended";

    const room = `isle-${lessonId}`;
    const jitsiUrl = `https://${JITSI_DOMAIN}/${room}#config.prejoinPageEnabled=true`;
    const where = mode === "link" ? (content?.joinUrl ?? "") : jitsiUrl;
    const calendar =
        start && end && state !== "ended"
            ? calendarLinks({
                  title,
                  start,
                  end,
                  where,
                  notes: content?.notes ?? "",
              })
            : null;

    return (
        <div className="my-4 space-y-4" data-testid="live-session">
            <div className="flex items-start gap-3">
                <Video className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                    <p className="font-medium" data-testid="live-when">
                        {start
                            ? start.toLocaleString(DATE_LOCALE, {
                                  weekday: "long",
                                  day: "numeric",
                                  month: "long",
                                  year: "numeric",
                                  hour: "numeric",
                                  minute: "2-digit",
                                  timeZoneName: "short",
                              })
                            : "Date and time to be announced"}
                    </p>
                    {start && (
                        <p className="text-sm text-muted-foreground">
                            {minutes} minutes
                            {repeatText && ` · ${repeatText}`}
                            {state === "open" && " · happening now"}
                            {state === "ended" && " · finished"}
                        </p>
                    )}
                </div>
            </div>

            {state === "open" && mode === "jitsi" && (
                <iframe
                    src={jitsiUrl}
                    title={`Live session: ${title}`}
                    allow="camera; microphone; display-capture; fullscreen; autoplay"
                    className="h-[70vh] w-full rounded-lg border"
                />
            )}
            {state === "open" && mode === "link" && content?.joinUrl && (
                <a
                    className={linkClass}
                    href={content.joinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="live-join"
                >
                    <PlayCircle className="h-4 w-4" />
                    Join the session
                </a>
            )}
            {state === "upcoming" && (
                <p className="text-sm text-muted-foreground">
                    {mode === "jitsi"
                        ? `The room opens ${OPENS_EARLY_MINUTES} minutes before the start.`
                        : "The join link appears shortly before the start."}
                </p>
            )}
            {state === "unscheduled" && mode === "link" && content?.joinUrl && (
                <a
                    className={linkClass}
                    href={content.joinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    <ExternalLink className="h-4 w-4" />
                    Join link
                </a>
            )}

            {calendar && (
                <div className="flex flex-wrap gap-2">
                    <a
                        className={linkClass}
                        href={calendar.ics}
                        download={`${title.replace(/[^\w-]+/g, "-")}.ics`}
                    >
                        <CalendarPlus className="h-4 w-4" />
                        Add to calendar (.ics)
                    </a>
                    <a
                        className={linkClass}
                        href={calendar.google}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        <CalendarPlus className="h-4 w-4" />
                        Google Calendar
                    </a>
                </div>
            )}

            {content?.notes && (
                <p className="whitespace-pre-wrap text-sm">{content.notes}</p>
            )}

            {content?.recordingUrl && (
                <a
                    className={linkClass}
                    href={content.recordingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="live-recording"
                >
                    <PlayCircle className="h-4 w-4" />
                    Watch the recording
                </a>
            )}
        </div>
    );
}
