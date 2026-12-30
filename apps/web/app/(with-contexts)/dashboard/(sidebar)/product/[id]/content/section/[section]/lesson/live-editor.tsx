"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import type { LiveContent } from "@/lib/live";

interface LiveEditorProps {
    content?: Partial<LiveContent>;
    onChange: (content: LiveContent) => void;
}

/** An ISO time as the "local" text a date-time box wants (yyyy-MM-ddTHH:mm). */
const toLocalInput = (iso?: string) => {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const MODES: { value: LiveContent["mode"]; label: string; help: string }[] = [
    {
        value: "link",
        label: "Join link",
        help: "A Zoom, Google Meet or Teams link. You use your own account to run the session.",
    },
    {
        value: "jitsi",
        label: "Jitsi room",
        help: "A video room inside this page, with faces, screen share and chat. Opens for members shortly before the start.",
    },
];

/** Edit a live session: when, how people join, and the recording afterwards. */
export function LiveEditor({ content, onChange }: LiveEditorProps) {
    const [value, setValue] = useState<LiveContent>({
        mode: "link",
        durationMinutes: 60,
        ...(content ?? {}),
    } as LiveContent);

    const update = (changes: Partial<LiveContent>) => {
        const next = { ...value, ...changes };
        setValue(next);
        onChange(next);
    };

    const mode = MODES.find((item) => item.value === value.mode) ?? MODES[0];
    const zone =
        value.timezone ||
        Intl.DateTimeFormat().resolvedOptions().timeZone ||
        "UTC";
    const repeat = value.repeat ?? null;
    const endKind = repeat?.until ? "until" : repeat?.count ? "count" : "never";
    const setRepeat = (changes: Record<string, unknown> | null) =>
        update({
            // Fix the zone when a repeat is first set, so it doesn't follow whoever edits next.
            timezone: zone,
            repeat: changes === null ? null : ({ interval: 1, ...(repeat ?? {}), ...changes } as any),
        });

    return (
        <div className="space-y-4" data-testid="live-editor">
            <div className="flex flex-wrap gap-2" role="radiogroup">
                {MODES.map((item) => (
                    <Button
                        key={item.value}
                        type="button"
                        role="radio"
                        aria-checked={value.mode === item.value}
                        variant="outline"
                        className={
                            value.mode === item.value
                                ? "border-black bg-black text-white hover:bg-black hover:text-white"
                                : "border-black bg-white text-black hover:bg-neutral-200 hover:text-black"
                        }
                        onClick={() => update({ mode: item.value })}
                    >
                        {item.label}
                    </Button>
                ))}
            </div>
            <p className="text-sm text-muted-foreground">{mode.help}</p>

            <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                    <Label htmlFor="live-start">Starts</Label>
                    <Input
                        id="live-start"
                        type="datetime-local"
                        value={toLocalInput(value.startsAt)}
                        onChange={(event) =>
                            update({
                                startsAt: event.target.value
                                    ? new Date(event.target.value).toISOString()
                                    : undefined,
                            })
                        }
                    />
                    <p className="text-xs text-muted-foreground">
                        In your time zone. Members see it in theirs.
                    </p>
                </div>
                <div className="space-y-1">
                    <Label htmlFor="live-length">Length (minutes)</Label>
                    <Input
                        id="live-length"
                        type="number"
                        min={5}
                        max={1440}
                        value={value.durationMinutes ?? 60}
                        onChange={(event) =>
                            update({
                                durationMinutes: Number(event.target.value),
                            })
                        }
                    />
                </div>
            </div>

            <div className="space-y-2 rounded-md border p-3">
                <div className="flex flex-wrap items-center gap-2">
                    <Label htmlFor="live-repeat">Repeats</Label>
                    <select
                        id="live-repeat"
                        className="h-8 rounded border border-black bg-white px-2 text-sm text-black"
                        value={repeat?.every ?? ""}
                        onChange={(event) =>
                            event.target.value
                                ? setRepeat({ every: event.target.value, by: undefined })
                                : setRepeat(null)
                        }
                    >
                        <option value="">Does not repeat</option>
                        <option value="day">Every day</option>
                        <option value="week">Every week</option>
                        <option value="month">Every month</option>
                        <option value="year">Every year</option>
                    </select>
                    {repeat && (
                        <>
                            <span className="text-sm">every</span>
                            <Input
                                aria-label="How many"
                                className="h-8 w-16"
                                type="number"
                                min={1}
                                max={99}
                                value={repeat.interval ?? 1}
                                onChange={(event) =>
                                    setRepeat({ interval: Math.max(1, Number(event.target.value) || 1) })
                                }
                            />
                            <span className="text-sm">{repeat.every}(s)</span>
                        </>
                    )}
                </div>
                {repeat?.every === "month" && (
                    <select
                        aria-label="Monthly on"
                        className="h-8 rounded border border-black bg-white px-2 text-sm text-black"
                        value={repeat.by ?? "date"}
                        onChange={(event) => setRepeat({ by: event.target.value })}
                    >
                        <option value="date">On the same date each month</option>
                        <option value="weekday">On the same weekday (for example the first Tuesday)</option>
                    </select>
                )}
                {repeat && (
                    <div className="flex flex-wrap items-center gap-2">
                        <Label htmlFor="live-ends">Ends</Label>
                        <select
                            id="live-ends"
                            className="h-8 rounded border border-black bg-white px-2 text-sm text-black"
                            value={endKind}
                            onChange={(event) => {
                                const kind = event.target.value;
                                const next: any = { ...repeat };
                                delete next.until;
                                delete next.count;
                                if (kind === "until") next.until = (value.startsAt ?? "").slice(0, 10) || undefined;
                                if (kind === "count") next.count = 10;
                                update({ timezone: zone, repeat: next });
                            }}
                        >
                            <option value="never">Never (shown a year ahead)</option>
                            <option value="until">On a date</option>
                            <option value="count">After a number of times</option>
                        </select>
                        {endKind === "until" && (
                            <Input
                                aria-label="Last date"
                                className="h-8 w-40"
                                type="date"
                                value={repeat.until ?? ""}
                                onChange={(event) => setRepeat({ until: event.target.value })}
                            />
                        )}
                        {endKind === "count" && (
                            <Input
                                aria-label="How many times"
                                className="h-8 w-20"
                                type="number"
                                min={1}
                                max={500}
                                value={repeat.count ?? 10}
                                onChange={(event) =>
                                    setRepeat({ count: Math.max(1, Number(event.target.value) || 1) })
                                }
                            />
                        )}
                    </div>
                )}
                {repeat && (
                    <>
                        <div className="space-y-1">
                            <Label htmlFor="live-zone">Time zone of the session</Label>
                            <Input
                                id="live-zone"
                                value={zone}
                                onChange={(event) => update({ timezone: event.target.value.trim() })}
                            />
                            <p className="text-xs text-muted-foreground">
                                For example Australia/Perth. Repeats keep this clock time all year, including
                                daylight saving.
                            </p>
                        </div>
                        <div className="space-y-1">
                            <Label htmlFor="live-skip">Dates with no session</Label>
                            <Textarea
                                id="live-skip"
                                rows={2}
                                placeholder="2026-12-25"
                                defaultValue={(value.skip ?? []).join(String.fromCharCode(10))}
                                onChange={(event) =>
                                    update({
                                        skip: event.target.value
                                            .split(/[\s,;]+/)
                                            .filter((x) => /^\d{4}-\d\d-\d\d$/.test(x)),
                                    })
                                }
                            />
                            <p className="text-xs text-muted-foreground">
                                One date per line (year-month-day), for a holiday say. Members see the next date that is on.
                            </p>
                        </div>
                    </>
                )}
            </div>

            {value.mode === "link" && (
                <div className="space-y-1">
                    <Label htmlFor="live-url">Join link</Label>
                    <Input
                        id="live-url"
                        type="url"
                        placeholder="https://"
                        value={value.joinUrl ?? ""}
                        onChange={(event) =>
                            update({ joinUrl: event.target.value })
                        }
                    />
                </div>
            )}

            <div className="space-y-1">
                <Label htmlFor="live-notes">Notes for members</Label>
                <Textarea
                    id="live-notes"
                    rows={3}
                    placeholder="What to bring, agenda, passcode"
                    value={value.notes ?? ""}
                    onChange={(event) => update({ notes: event.target.value })}
                />
            </div>

            <div className="space-y-1">
                <Label htmlFor="live-recording">Recording (add it afterwards)</Label>
                <Input
                    id="live-recording"
                    type="url"
                    placeholder="https://"
                    value={value.recordingUrl ?? ""}
                    onChange={(event) =>
                        update({ recordingUrl: event.target.value })
                    }
                />
            </div>
        </div>
    );
}
