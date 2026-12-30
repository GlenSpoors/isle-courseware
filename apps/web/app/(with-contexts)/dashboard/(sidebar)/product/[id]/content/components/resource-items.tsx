"use client";

import { useContext, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AddressContext } from "@components/contexts";
import { useMediaLit, useToast } from "@courselit/components-library";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import { TOAST_TITLE_ERROR, TOAST_TITLE_SUCCESS } from "@ui-config/strings";
import { itemWordFor, kindLabel } from "@/lib/product-kinds";
import type { Group } from "@courselit/common-models";
import { sortLessonsForSection, type LessonSummary } from "./helpers";

/** The kind of item a new product of each kind starts with. */
const FIRST_ITEM: Record<string, { type: string; label: string }> = {
    software: { type: "software", label: "Add the software" },
    game: { type: "software", label: "Add the game" },
    album: { type: "audio", label: "Add a track" },
    book: { type: "pdf", label: "Add the book (PDF)" },
    art: { type: "carousel", label: "Add pictures" },
    download: { type: "file", label: "Add a file" },
};

// What an album plays; everything else in an album is an extra.
const TRACK_TYPES = ["audio", "embed"];

const MUTATION_ADD_GROUP = `
    mutation AddGroup($courseId: String!, $name: String!) {
        course: addGroup(id: $courseId, name: $name) {
            groups { id name rank }
        }
    }
`;

/** "03 - Goblin_Moon.mp3" becomes "Goblin Moon". */
export const titleFromFileName = (fileName: string) =>
    fileName
        .replace(/\.[^.]+$/, "")
        .replace(/^\s*\d{1,3}\s*[-_.)]?\s+/, "")
        .replace(/_/g, " ")
        .trim() || fileName;

const naturalSort = (a: File, b: File) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });

const typeForFile = (file: File) => {
    if (file.type.startsWith("audio/")) return "audio";
    if (file.type.startsWith("video/")) return "video";
    if (file.type === "application/pdf") return "pdf";
    if (file.type.startsWith("image/")) return "image";
    return "file";
};

/**
 * The content of a product that is not a course (album, book, software…): its
 * items in a plain list, one-click and many-at-once upload, and publishing or
 * hiding several at a time. An album splits its items into Tracks and Extras.
 */
export default function ResourceItems({
    product,
    sections,
    onChanged,
}: {
    product: { courseId: string; kind?: string; type?: string; lessons?: any[] };
    sections: Group[];
    onChanged?: () => void;
}) {
    const router = useRouter();
    const { toast } = useToast();
    const fetch = useGraphQLFetch();
    const address = useContext(AddressContext);
    const [busy, setBusy] = useState("");
    const [selected, setSelected] = useState<string[]>([]);
    const [publishOnUpload, setPublishOnUpload] = useState(false);
    const [dragging, setDragging] = useState(false);
    const input = useRef<HTMLInputElement | null>(null);
    const kind = product.kind || "download";
    const first = FIRST_ITEM[kind] ?? FIRST_ITEM.download;
    const word = itemWordFor(kind);
    const isAlbum = kind === "album";

    const signatureEndpoint = `${address.backend}/api/media/presigned`;
    const privateUpload = useMediaLit({ signatureEndpoint, access: "private" });
    const publicUpload = useMediaLit({ signatureEndpoint, access: "public" });

    const lessons: LessonSummary[] = sections.flatMap((section) =>
        sortLessonsForSection(product.lessons ?? [], section),
    );
    const tracks = isAlbum
        ? lessons.filter((l) => TRACK_TYPES.includes(String(l.type).toLowerCase()))
        : lessons;
    const extras = isAlbum
        ? lessons.filter((l) => !TRACK_TYPES.includes(String(l.type).toLowerCase()))
        : [];

    const graph = async (query: string, variables: Record<string, unknown> = {}) =>
        fetch.setPayload({ query, variables }).build().exec();

    const failed = (err: any) =>
        toast({
            title: TOAST_TITLE_ERROR,
            description: err.message,
            variant: "destructive",
        });

    // Every item lives in a group; a resource just needs one, quietly.
    const groupId = async (): Promise<string> => {
        const existing = sections[0]?.id;
        if (existing) return existing;
        const response = await graph(MUTATION_ADD_GROUP, {
            courseId: product.courseId,
            name: "Items",
        });
        const created = response?.course?.groups?.[0]?.id;
        if (!created) throw new Error("Could not create a place for the item.");
        return created;
    };

    const addItem = async (type?: string) => {
        setBusy("Opening…");
        try {
            const id = await groupId();
            router.push(
                `/dashboard/product/${product.courseId}/content/section/${id}/lesson${type ? `?type=${type}` : ""}`,
            );
        } catch (err: any) {
            failed(err);
            setBusy("");
        }
    };

    // ---- Many files at once -------------------------------------------------
    const createOne = async (
        gid: string,
        type: string,
        title: string,
        content: string,
    ) => {
        const response = await graph(
            `mutation ($lessonData: LessonInput!) {
                lesson: createLesson(lessonData: $lessonData) { lessonId }
            }`,
            {
                lessonData: {
                    title,
                    type: type.toUpperCase(),
                    content,
                    courseId: product.courseId,
                    groupId: gid,
                    requiresEnrollment: true,
                    // Drafts by default: review, then publish them together.
                    published: publishOnUpload,
                },
            },
        );
        return response.lesson.lessonId as string;
    };

    const uploadMany = async (files: File[]) => {
        if (!files.length) return;
        const sorted = [...files].sort(naturalSort);
        const gid = await groupId();
        let done = 0;
        const pictures = sorted.filter((f) => typeForFile(f) === "image");
        const others = sorted.filter((f) => typeForFile(f) !== "image");

        for (const file of others) {
            setBusy(`Uploading ${file.name} (${++done} of ${sorted.length})…`);
            try {
                const type = typeForFile(file);
                const media = await privateUpload.uploadFile(file, {
                    caption: file.name,
                });
                const id = await createOne(gid, type, titleFromFileName(file.name), "{}");
                await graph(
                    `mutation ($id: ID!, $media: MediaInput) {
                        lesson: updateLesson(lessonData: { id: $id, media: $media }) { lessonId }
                    }`,
                    { id, media: Object.assign({}, media, { file: null }) },
                );
            } catch (err: any) {
                failed(new Error(`${file.name}: ${err.message}`));
            }
        }

        // Pictures go together into one set of pictures, each with its own title.
        if (pictures.length) {
            const items: any[] = [];
            for (const file of pictures) {
                setBusy(`Uploading ${file.name} (${++done} of ${sorted.length})…`);
                try {
                    const media = await publicUpload.uploadFile(file, {
                        caption: file.name,
                    });
                    items.push({
                        mediaId: media.mediaId,
                        kind: "image",
                        file: media.file,
                        thumbnail: media.thumbnail,
                        title: titleFromFileName(file.name),
                        caption: "",
                        alt: "",
                    });
                } catch (err: any) {
                    failed(new Error(`${file.name}: ${err.message}`));
                }
            }
            if (items.length) {
                try {
                    await createOne(gid, "carousel", "Pictures", JSON.stringify({ items }));
                } catch (err: any) {
                    failed(err);
                }
            }
        }
        setBusy("");
        toast({
            title: TOAST_TITLE_SUCCESS,
            description: publishOnUpload
                ? "Uploaded and published."
                : "Uploaded as drafts. Tick them and choose Publish when ready.",
        });
        onChanged?.();
    };

    // ---- Changing several at once -----------------------------------------
    const bulk = async (what: "publish" | "hide" | "delete") => {
        if (!selected.length) return;
        if (
            what === "delete" &&
            !window.confirm(
                `Delete ${selected.length} ${word}${selected.length === 1 ? "" : "s"}? This cannot be undone.`,
            )
        ) {
            return;
        }
        setBusy("Working…");
        try {
            for (const id of selected) {
                if (what === "delete") {
                    await graph(`mutation ($id: String!) { r: deleteLesson(id: $id) }`, { id });
                } else {
                    await graph(
                        `mutation ($id: ID!, $published: Boolean) { l: updateLesson(lessonData: { id: $id, published: $published }) { lessonId } }`,
                        { id, published: what === "publish" },
                    );
                }
            }
            setSelected([]);
            onChanged?.();
        } catch (err: any) {
            failed(err);
        } finally {
            setBusy("");
        }
    };

    const list = (title: string, rows: LessonSummary[]) => (
        <section className="space-y-2" key={title}>
            <h2 className="text-base font-semibold">{title}</h2>
            {rows.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing here yet.</p>
            ) : (
                <ul className="divide-y rounded-md border">
                    {rows.map((lesson) => (
                        <li
                            key={lesson.lessonId}
                            className="flex items-center gap-3 p-3"
                        >
                            <input
                                type="checkbox"
                                aria-label={`Select ${lesson.title}`}
                                checked={selected.includes(lesson.lessonId)}
                                onChange={(event) =>
                                    setSelected(
                                        event.target.checked
                                            ? [...selected, lesson.lessonId]
                                            : selected.filter((id) => id !== lesson.lessonId),
                                    )
                                }
                            />
                            <span className="flex-1">
                                {lesson.title}
                                <span className="ml-2 text-xs text-muted-foreground">
                                    {String(lesson.type).toLowerCase()}
                                </span>
                            </span>
                            <span
                                className={`rounded border px-1.5 text-xs ${lesson.published ? "border-black" : "border-dashed text-muted-foreground"}`}
                            >
                                {lesson.published ? "Published" : "Draft"}
                            </span>
                            <Button variant="outline" size="sm" asChild>
                                <Link
                                    href={`/dashboard/product/${product.courseId}/content/section/${lesson.groupId}/lesson?id=${lesson.lessonId}`}
                                >
                                    Edit
                                </Link>
                            </Button>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );

    const everyId = lessons.map((lesson) => lesson.lessonId);

    return (
        <div className="space-y-5" data-testid="resource-items">
            <p className="text-sm text-muted-foreground">
                {kindLabel(kind)}: people get these as soon as they have it.
                Items are drafts until published.
            </p>

            <div
                className={`rounded-md border-2 border-dashed p-4 text-center text-sm ${dragging ? "border-black bg-neutral-100" : "border-neutral-300"}`}
                onDragOver={(event) => {
                    if (event.dataTransfer.types.includes("Files")) {
                        event.preventDefault();
                        setDragging(true);
                    }
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                    event.preventDefault();
                    setDragging(false);
                    void uploadMany(Array.from(event.dataTransfer.files)).catch(failed);
                }}
                data-testid="batch-upload"
            >
                <p className="mb-2 text-muted-foreground">
                    Drop many files here at once (songs, PDFs, pictures…), or
                </p>
                <Button
                    type="button"
                    variant="outline"
                    className="border-black bg-white text-black hover:bg-neutral-200 hover:text-black"
                    disabled={!!busy}
                    onClick={() => input.current?.click()}
                >
                    <Upload className="mr-2 h-4 w-4" />
                    Choose several files
                </Button>
                <input
                    ref={input}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(event) => {
                        void uploadMany(Array.from(event.target.files ?? [])).catch(failed);
                        event.target.value = "";
                    }}
                />
                <label className="mt-3 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                    <input
                        type="checkbox"
                        checked={publishOnUpload}
                        onChange={(event) => setPublishOnUpload(event.target.checked)}
                    />
                    Publish them as they upload (otherwise they are drafts)
                </label>
                <p className="mt-1 text-xs text-muted-foreground">
                    Titles come from the file names; they are added in file name
                    order. Pictures are gathered into one set.
                </p>
                {busy && <p className="mt-2 font-medium">{busy}</p>}
            </div>

            {lessons.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                    <label className="flex items-center gap-1">
                        <input
                            type="checkbox"
                            checked={selected.length === everyId.length}
                            onChange={(event) =>
                                setSelected(event.target.checked ? everyId : [])
                            }
                        />
                        Select all
                    </label>
                    <span className="text-muted-foreground">
                        {selected.length} selected
                    </span>
                    <Button size="sm" variant="outline" disabled={!selected.length || !!busy} onClick={() => void bulk("publish")}>
                        Publish
                    </Button>
                    <Button size="sm" variant="outline" disabled={!selected.length || !!busy} onClick={() => void bulk("hide")}>
                        Hide (draft)
                    </Button>
                    <Button size="sm" variant="outline" disabled={!selected.length || !!busy} onClick={() => void bulk("delete")}>
                        Delete
                    </Button>
                </div>
            )}

            {list(isAlbum ? "Tracks" : "Items", tracks)}
            {isAlbum && list("Extras", extras)}

            <div className="flex flex-wrap gap-2">
                <Button type="button" disabled={!!busy} onClick={() => void addItem(first.type)}>
                    <Plus className="mr-2 h-4 w-4" />
                    {first.label}
                </Button>
                {kind === "book" && (
                    <Button type="button" variant="outline" disabled={!!busy} onClick={() => void addItem("file")}>
                        Add an e-book (EPUB)
                    </Button>
                )}
                {isAlbum && (
                    <Button type="button" variant="outline" disabled={!!busy} onClick={() => void addItem("embed")}>
                        Add a track from Bandcamp, YouTube, Spotify…
                    </Button>
                )}
                <Button type="button" variant="outline" disabled={!!busy} onClick={() => void addItem()}>
                    Add an extra resource
                </Button>
            </div>
        </div>
    );
}
