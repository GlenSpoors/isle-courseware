"use client";

import { useCallback, useContext, useEffect, useRef, useState } from "react";
import {
    AudioLines,
    FileText,
    FileUp,
    ClipboardCheck,
    CalendarClock,
    Code2,
    Film,
    GalleryHorizontal,
    Presentation,
    HelpCircle,
    Plus,
    Text as TextIcon,
    Tv,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AddressContext, ProfileContext } from "@components/contexts";
import { Constants, Media, Profile } from "@courselit/common-models";
import { FetchBuilder } from "@courselit/utils";
import {
    MediaSelector,
    useMediaLit,
    useToast,
} from "@courselit/components-library";
import { emptyDoc as TextEditorEmptyDoc } from "@courselit/text-editor";
import { TOAST_TITLE_ERROR } from "@ui-config/strings";
import { MIMETYPE_IMAGE } from "@ui-config/constants";
import { PartEditor } from "./part-editor";

export interface SessionHeader {
    subtitle?: string;
    // Height of the banner picture in pixels.
    bannerHeight?: number;
}

export const DEFAULT_BANNER_HEIGHT = 240;

const PART_TYPES = [
    {
        value: Constants.LessonType.TEXT,
        label: "Text",
        icon: TextIcon,
        content: JSON.stringify(TextEditorEmptyDoc),
    },
    {
        value: Constants.LessonType.VIDEO,
        label: "Video",
        icon: Film,
        content: "{}",
    },
    {
        value: Constants.LessonType.AUDIO,
        label: "Audio",
        icon: AudioLines,
        content: "{}",
    },
    {
        value: Constants.LessonType.PDF,
        label: "PDF",
        icon: FileText,
        content: "{}",
    },
    {
        value: Constants.LessonType.FILE,
        label: "File",
        icon: FileUp,
        content: "{}",
    },
    {
        value: Constants.LessonType.ACTIVITY,
        label: "Activity",
        icon: ClipboardCheck,
        content: JSON.stringify(TextEditorEmptyDoc),
        activity: { submissionType: "either", visibility: "mentors" },
    },
    {
        value: Constants.LessonType.CAROUSEL,
        label: "Carousel",
        icon: GalleryHorizontal,
        content: JSON.stringify({ items: [] }),
    },
    {
        value: Constants.LessonType.LIVE,
        label: "Live session",
        icon: CalendarClock,
        content: JSON.stringify({ mode: "link", durationMinutes: 60 }),
    },
    {
        value: Constants.LessonType.SOFTWARE,
        label: "Software",
        icon: Code2,
        content: JSON.stringify({ mode: "file" }),
    },
    {
        // Slides are an embed: paste a Google Slides or PowerPoint link.
        value: Constants.LessonType.EMBED,
        label: "Slides",
        icon: Presentation,
        content: JSON.stringify({ value: "https://" }),
    },
    {
        value: Constants.LessonType.EMBED,
        label: "Embed",
        icon: Tv,
        content: JSON.stringify({ value: "https://" }),
    },
    {
        value: Constants.LessonType.QUIZ,
        label: "Quiz",
        icon: HelpCircle,
        content: "{}",
    },
];

interface SessionEditorProps {
    unitId: string;
    courseId: string;
    groupId: string;
}

/**
 * Everything in a session on one long page: its header (banner and intro line)
 * and every part, each editable in place.
 */
export function SessionEditor({
    unitId,
    courseId,
    groupId,
}: SessionEditorProps) {
    const address = useContext(AddressContext);
    const { profile } = useContext(ProfileContext);
    const { toast } = useToast();
    const [loaded, setLoaded] = useState(false);
    const [parts, setParts] = useState<string[]>([]);
    const [header, setHeader] = useState<SessionHeader>({});
    const [banner, setBanner] = useState<Partial<Media> | undefined>();
    const headerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const latest = useRef({ parts, header });
    latest.current = { parts, header };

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

    const fail = useCallback(
        (err: any) =>
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            }),
        [toast],
    );

    useEffect(() => {
        (async () => {
            try {
                const response = await graph(`query {
                    lesson: getLesson(id: "${unitId}") {
                        content
                        media { mediaId, originalFileName, mimeType, size,
                                access, file, thumbnail, caption }
                    }
                }`);
                setParts(response.lesson?.content?.parts ?? []);
                setHeader(response.lesson?.content?.header ?? {});
                setBanner(response.lesson?.media?.mediaId ? response.lesson.media : undefined);
            } catch (err: any) {
                fail(err);
            } finally {
                setLoaded(true);
            }
        })();
    }, [graph, unitId, fail]);

    // A session's content is { parts, header }: always written whole.
    const writeContent = useCallback(
        async (next: { parts: string[]; header: SessionHeader }) => {
            try {
                await graph({
                    query: `mutation ($lessonData: LessonUpdateInput!) {
                        lesson: updateLesson(lessonData: $lessonData) { lessonId }
                    }`,
                    variables: {
                        lessonData: {
                            id: unitId,
                            content: JSON.stringify(next),
                        },
                    },
                });
            } catch (err: any) {
                fail(err);
            }
        },
        [graph, unitId, fail],
    );

    const changeHeader = (updates: Partial<SessionHeader>) => {
        const next = { ...latest.current.header, ...updates };
        setHeader(next);
        if (headerTimer.current) clearTimeout(headerTimer.current);
        headerTimer.current = setTimeout(
            () =>
                writeContent({
                    parts: latest.current.parts,
                    header: latest.current.header,
                }),
            700,
        );
    };

    const saveBanner = async (media?: Media) => {
        setBanner(media);
        try {
            await graph({
                query: `mutation ($id: ID!, $media: MediaInput) {
                    lesson: updateLesson(lessonData: { id: $id, media: $media }) { lessonId }
                }`,
                variables: {
                    id: unitId,
                    media: media
                        ? Object.assign({}, media, {
                              file: media.access === "public" ? media.file : null,
                          })
                        : null,
                },
            });
        } catch (err: any) {
            fail(err);
        }
    };

    const move = (index: number, by: -1 | 1) => {
        const target = index + by;
        if (target < 0 || target >= parts.length) return;
        const next = [...parts];
        [next[index], next[target]] = [next[target], next[index]];
        setParts(next);
        writeContent({ parts: next, header });
    };

    const remove = async (partId: string) => {
        if (!window.confirm("Delete this part? This cannot be undone.")) return;
        try {
            await graph(`mutation { result: deleteLesson(id: "${partId}") }`);
            setParts(parts.filter((id) => id !== partId));
        } catch (err: any) {
            fail(err);
        }
    };

    // Creates a part and returns its id (also adds it to the page).
    const createPart = async (
        type: string,
        title: string,
        content: string,
        activity?: Record<string, unknown>,
    ): Promise<string> => {
        const response = await graph({
            query: `mutation ($lessonData: LessonInput!) {
                lesson: createLesson(lessonData: $lessonData) { lessonId }
            }`,
            variables: {
                lessonData: {
                    title,
                    type: type.toUpperCase(),
                    content,
                    courseId,
                    groupId,
                    requiresEnrollment: true,
                    published: true,
                    parentLessonId: unitId,
                    ...(activity
                        ? { activity: JSON.stringify(activity) }
                        : {}),
                },
            },
        });
        const id: string = response.lesson.lessonId;
        setParts((previous) => [...previous, id]);
        return id;
    };

    const addPart = async (type: (typeof PART_TYPES)[number]) => {
        try {
            await createPart(
                type.value,
                `New ${type.label.toLowerCase()} part`,
                type.content,
                "activity" in type ? type.activity : undefined,
            );
        } catch (err: any) {
            fail(err);
        }
    };

    // ---- Dropping files onto the page: each becomes a part of the right kind ----
    const signatureEndpoint = `${address.backend}/api/media/presigned`;
    const privateUpload = useMediaLit({
        signatureEndpoint,
        access: "private",
    });
    const publicUpload = useMediaLit({ signatureEndpoint, access: "public" });
    const [dragging, setDragging] = useState(false);
    const [uploading, setUploading] = useState("");

    const partTypeForFile = (file: File) => {
        if (file.type.startsWith("image/")) return Constants.LessonType.TEXT;
        if (file.type.startsWith("video/")) return Constants.LessonType.VIDEO;
        if (file.type.startsWith("audio/")) return Constants.LessonType.AUDIO;
        if (file.type === "application/pdf") return Constants.LessonType.PDF;
        return Constants.LessonType.FILE;
    };

    const addPartFromFile = async (file: File) => {
        const type = partTypeForFile(file);
        const title = file.name.replace(/\.[^.]+$/, "");
        if (type === Constants.LessonType.TEXT) {
            // A picture goes into a text part, where it can be placed and cropped.
            const media = await publicUpload.uploadFile(file, {
                caption: file.name,
            });
            await createPart(
                type,
                title,
                JSON.stringify({
                    type: "doc",
                    content: [
                        {
                            type: "image",
                            attrs: {
                                src: media.file,
                                alt: file.name,
                                title: file.name,
                            },
                        },
                        { type: "paragraph" },
                    ],
                }),
            );
            return;
        }
        const media = await privateUpload.uploadFile(file, {
            caption: file.name,
        });
        const id = await createPart(type, title, "{}");
        await graph({
            query: `mutation ($id: ID!, $media: MediaInput) {
                lesson: updateLesson(lessonData: { id: $id, media: $media }) { lessonId }
            }`,
            variables: {
                id,
                media: Object.assign({}, media, { file: null }),
            },
        });
    };

    const onDropFiles = async (event: React.DragEvent) => {
        event.preventDefault();
        setDragging(false);
        const files = Array.from(event.dataTransfer.files);
        for (let i = 0; i < files.length; i++) {
            setUploading(`Uploading ${files[i].name} (${i + 1} of ${files.length})…`);
            try {
                await addPartFromFile(files[i]);
            } catch (err: any) {
                fail(new Error(`${files[i].name}: ${err.message}`));
            }
        }
        setUploading("");
    };

    if (!loaded) {
        return <p className="text-sm text-muted-foreground">Loading…</p>;
    }

    return (
        <div className="space-y-8">
            <section className="space-y-4" data-testid="session-header">
                <div>
                    <h2 className="font-semibold">Session header</h2>
                    <p className="text-sm text-muted-foreground">
                        Shown at the top of the session, above its parts.
                    </p>
                </div>
                <div className="space-y-2">
                    <Label htmlFor="session-subtitle">Introduction line</Label>
                    <Textarea
                        id="session-subtitle"
                        value={header.subtitle ?? ""}
                        placeholder="e.g. Week 3: Microphones and signal flow"
                        onChange={(e) =>
                            changeHeader({ subtitle: e.target.value })
                        }
                    />
                </div>
                <div className="space-y-2">
                    <Label>Banner picture</Label>
                    <p className="text-xs text-muted-foreground">
                        Wide pictures work best: about 1600 × 400 px. The
                        picture fills the width of the page and is cropped to
                        the height below.
                    </p>
                    <MediaSelector
                        library
                        title=""
                        src={banner?.file || banner?.thumbnail || ""}
                        srcTitle={banner?.originalFileName || ""}
                        onSelection={(media?: Media) => media && saveBanner(media)}
                        onRemove={() => saveBanner(undefined)}
                        mimeTypesToShow={[...MIMETYPE_IMAGE]}
                        strings={{}}
                        profile={profile as Profile}
                        address={address}
                        mediaId={banner?.mediaId}
                        type="lesson"
                    />
                </div>
                {banner?.mediaId && (
                    <div className="space-y-2">
                        <Label htmlFor="banner-height">
                            Banner height (pixels)
                        </Label>
                        <Input
                            id="banner-height"
                            type="number"
                            min={60}
                            max={800}
                            className="w-32"
                            value={header.bannerHeight ?? DEFAULT_BANNER_HEIGHT}
                            onChange={(e) =>
                                changeHeader({
                                    bannerHeight: Math.min(
                                        800,
                                        Math.max(
                                            60,
                                            Number(e.target.value) ||
                                                DEFAULT_BANNER_HEIGHT,
                                        ),
                                    ),
                                })
                            }
                        />
                    </div>
                )}
            </section>

            <section
                className={`space-y-4 rounded-md ${dragging ? "outline-dashed outline-2 outline-offset-4 outline-black" : ""}`}
                data-testid="session-parts"
                onDragOver={(event) => {
                    if (event.dataTransfer.types.includes("Files")) {
                        event.preventDefault();
                        setDragging(true);
                    }
                }}
                onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node)) {
                        setDragging(false);
                    }
                }}
                onDrop={onDropFiles}
                // A text box takes pictures dropped on it and keeps the drop to itself: put the highlight away.
                onDropCapture={() => setDragging(false)}
            >
                <div>
                    <h2 className="font-semibold">Parts</h2>
                    <p className="text-sm text-muted-foreground">
                        Students work through the parts in order and complete
                        each one. Everything is saved as you type. Drop files
                        anywhere here to add them as parts.
                    </p>
                    {uploading && (
                        <p
                            className="mt-1 text-sm font-medium"
                            data-testid="session-upload-status"
                        >
                            {uploading}
                        </p>
                    )}
                </div>
                {parts.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                        No parts yet. Add the first one below.
                    </p>
                )}
                <div className="space-y-4">
                    {parts.map((partId, index) => (
                        <PartEditor
                            key={partId}
                            partId={partId}
                            index={index}
                            count={parts.length}
                            onMove={(by) => move(index, by)}
                            onDelete={() => remove(partId)}
                        />
                    ))}
                </div>
                <div className="flex flex-wrap items-center gap-2 rounded-md border border-dashed p-3">
                    <span className="mr-2 flex items-center text-sm text-muted-foreground">
                        <Plus className="mr-1 h-4 w-4" />
                        Add part
                    </span>
                    {PART_TYPES.map((type) => (
                        <Button
                            key={type.label}
                            type="button"
                            variant="outline"
                            size="sm"
                            className="border-black bg-white text-black hover:bg-neutral-200 hover:text-black"
                            onClick={() => addPart(type)}
                        >
                            <type.icon className="mr-1 h-4 w-4" />
                            {type.label}
                        </Button>
                    ))}
                </div>
            </section>
        </div>
    );
}
