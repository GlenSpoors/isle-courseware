"use client";

import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { AddressContext } from "@components/contexts";
import { Constants, Lesson } from "@courselit/common-models";
import { FetchBuilder } from "@courselit/utils";
import { useToast } from "@courselit/components-library";
import { LessonContentRenderer } from "./lesson-content-renderer";

const MEDIA_TYPES: string[] = [
    Constants.LessonType.VIDEO,
    Constants.LessonType.AUDIO,
    Constants.LessonType.PDF,
    Constants.LessonType.FILE,
];

type SaveState = "idle" | "saving" | "saved" | "error";

interface PartEditorProps {
    partId: string;
    index: number;
    count: number;
    onMove: (by: -1 | 1) => void;
    onDelete: () => void;
}

/**
 * One part of a session, edited in place. Changes are saved a moment after
 * the author stops typing, so the whole session can be written on one page.
 */
export function PartEditor({
    partId,
    index,
    count,
    onMove,
    onDelete,
}: PartEditorProps) {
    const address = useContext(AddressContext);
    const { toast } = useToast();
    const [lesson, setLesson] = useState<Partial<Lesson> | null>(null);
    const [content, setContent] = useState<any>(null);
    const [open, setOpen] = useState(true);
    const [state, setState] = useState<SaveState>("idle");
    const [message, setMessage] = useState("");

    const latest = useRef<{ lesson: Partial<Lesson> | null; content: any }>({
        lesson: null,
        content: null,
    });
    latest.current = { lesson, content };
    const dirty = useRef(false);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const graph = useCallback(
        (payload: string | { query: string; variables: any }) =>
            new FetchBuilder()
                .setUrl(`${address.backend}/api/graph`)
                .setPayload(payload)
                .setIsGraphQLEndpoint(true)
                .build()
                .exec(),
        [address.backend],
    );

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const response = await graph(`query {
                    lesson: getLesson(id: "${partId}") {
                        lessonId, title, type, content, published,
                        requiresEnrollment, downloadable, activity, transcript,
                        media { mediaId, originalFileName, mimeType, size,
                                access, file, thumbnail, caption }
                    }
                }`);
                if (cancelled || !response.lesson) return;
                setLesson({
                    ...response.lesson,
                    type: String(response.lesson.type).toLowerCase(),
                });
                setContent(response.lesson.content);
            } catch (err: any) {
                setState("error");
                setMessage(err.message);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [graph, partId]);

    const save = useCallback(async () => {
        const { lesson: current, content: currentContent } = latest.current;
        if (!current || !dirty.current) return;
        dirty.current = false;
        setState("saving");
        const isMedia = MEDIA_TYPES.includes(current.type as string);
        try {
            await graph({
                query: `mutation ($lessonData: LessonUpdateInput!) {
                    lesson: updateLesson(lessonData: $lessonData) { lessonId }
                }`,
                variables: {
                    lessonData: {
                        id: partId,
                        title: current.title,
                        published: !!current.published,
                        ...(current.type === Constants.LessonType.ACTIVITY
                            ? { activity: JSON.stringify(current.activity ?? {}) }
                            : {}),
                        ...(current.type === Constants.LessonType.VIDEO ||
                        current.type === Constants.LessonType.AUDIO
                            ? { transcript: current.transcript ?? "" }
                            : {}),
                        ...(isMedia
                            ? {}
                            : { content: JSON.stringify(currentContent) }),
                    },
                },
            });
            setState("saved");
            setMessage("");
        } catch (err: any) {
            setState("error");
            setMessage(err.message);
            toast({
                title: "Not saved",
                description: `${current.title}: ${err.message}`,
                variant: "destructive",
            });
        }
    }, [graph, partId, toast]);

    // `save` changes identity when the toast helper does, so go through a ref.
    const saveRef = useRef(save);
    saveRef.current = save;

    const changed = () => {
        dirty.current = true;
        setState("idle");
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => saveRef.current(), 900);
    };

    // Write anything still waiting when the editor goes away.
    useEffect(
        () => () => {
            if (timer.current) clearTimeout(timer.current);
            saveRef.current();
        },
        [],
    );

    if (!lesson) {
        return (
            <div className="rounded-md border p-4 text-sm text-muted-foreground">
                {state === "error" ? message : "Loading…"}
            </div>
        );
    }

    return (
        <section className="rounded-md border" data-testid={`part-${partId}`}>
            <div className="flex items-center gap-2 border-b bg-muted/40 p-2">
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={open ? "Collapse part" : "Expand part"}
                    onClick={() => setOpen(!open)}
                >
                    {open ? (
                        <ChevronDown className="h-4 w-4" />
                    ) : (
                        <ChevronRight className="h-4 w-4" />
                    )}
                </Button>
                <span className="w-5 text-sm text-muted-foreground">
                    {index + 1}
                </span>
                <Input
                    value={lesson.title ?? ""}
                    aria-label="Part title"
                    className="h-8 flex-1"
                    onChange={(e) => {
                        setLesson({ ...lesson, title: e.target.value });
                        changed();
                    }}
                />
                <span className="hidden text-xs capitalize text-muted-foreground sm:inline">
                    {lesson.type}
                </span>
                <label className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Switch
                        checked={!!lesson.published}
                        onCheckedChange={(checked) => {
                            setLesson({ ...lesson, published: checked });
                            changed();
                        }}
                    />
                    Published
                </label>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Move part up"
                    disabled={index === 0}
                    onClick={() => onMove(-1)}
                >
                    <ArrowUp className="h-4 w-4" />
                </Button>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Move part down"
                    disabled={index === count - 1}
                    onClick={() => onMove(1)}
                >
                    <ArrowDown className="h-4 w-4" />
                </Button>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Delete part"
                    onClick={onDelete}
                >
                    <Trash2 className="h-4 w-4" />
                </Button>
            </div>
            {open && (
                <div className="p-4">
                    <LessonContentRenderer
                        lesson={lesson}
                        errors={{}}
                        onContentChange={(next: any) => {
                            setContent(next);
                            changed();
                        }}
                        onLessonChange={(updates) => {
                            setLesson((previous) => ({
                                ...previous,
                                ...updates,
                            }));
                            if ("transcript" in updates) changed();
                        }}
                    />
                    <p
                        className={`mt-2 text-xs ${state === "error" ? "text-red-500" : "text-muted-foreground"}`}
                    >
                        {state === "saving" && "Saving…"}
                        {state === "saved" && "Saved"}
                        {state === "error" && `Not saved: ${message}`}
                    </p>
                </div>
            )}
        </section>
    );
}
