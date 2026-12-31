"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Paperclip, X } from "lucide-react";
import { DATE_LOCALE, FetchBuilder } from "@courselit/utils";
import { TextRenderer } from "@courselit/page-blocks";
import { useMediaLit, useToast } from "@courselit/components-library";
import type {
    ActivitySettings,
    Address,
    TextEditorContent,
} from "@courselit/common-models";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { TOAST_TITLE_ERROR } from "@ui-config/strings";

interface SubmissionFile {
    mediaId: string;
    originalFileName?: string;
    mimeType?: string;
    size?: number;
    file?: string;
}

interface Feedback {
    authorName: string;
    text: string;
    createdAt: string;
}

interface Submission {
    submissionId: string;
    userId: string;
    userName: string;
    userEmail?: string;
    text: string;
    files: SubmissionFile[];
    status: "submitted" | "done" | "needs-work";
    version: number;
    updatedAt: string;
    feedback: Feedback[];
    // Set when the activity has an assessment (Marks page).
    assessment?: { assessmentId: string; title: string; maxMark: number };
    mark?: number | null;
    markReleased?: boolean;
}

const STATUS_LABEL: Record<Submission["status"], string> = {
    submitted: "Handed in",
    done: "Done",
    "needs-work": "Needs more work",
};

const when = (iso?: string) =>
    iso ? new Date(iso).toLocaleString(DATE_LOCALE) : "";

function StatusChip({ status }: { status: Submission["status"] }) {
    return (
        <span
            className={`rounded-full border border-black px-2 py-0.5 text-xs ${status === "done" ? "bg-black text-white" : "bg-white text-black"}`}
        >
            {STATUS_LABEL[status]}
        </span>
    );
}

function Files({ files }: { files: SubmissionFile[] }) {
    if (!files?.length) return null;
    return (
        <ul className="mt-2 space-y-1 text-sm">
            {files.map((file) => (
                <li key={file.mediaId} className="flex items-center gap-1">
                    <Paperclip className="h-3 w-3" />
                    {file.file ? (
                        <a
                            href={file.file}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline"
                        >
                            {file.originalFileName || "File"}
                        </a>
                    ) : (
                        <span>{file.originalFileName || "File"}</span>
                    )}
                </li>
            ))}
        </ul>
    );
}

interface Props {
    lessonId: string;
    courseId: string;
    instructions: TextEditorContent;
    settings?: ActivitySettings | null;
    address: Address;
    enrolled: boolean;
    preview: boolean;
    theme?: any;
}

/**
 * An activity: its instructions, a place to hand in work, feedback from mentors, and for
 * mentors the list of everything handed in with a box to reply.
 */
export default function ActivityViewer({
    lessonId,
    courseId,
    instructions,
    settings,
    address,
    enrolled,
    preview,
    theme,
}: Props) {
    const { toast } = useToast();
    const type = settings?.submissionType ?? "either";
    const visibility = settings?.visibility ?? "mentors";
    const [mine, setMine] = useState<Submission | null>(null);
    const [others, setOthers] = useState<Submission[]>([]);
    const [staff, setStaff] = useState(false);
    const [text, setText] = useState("");
    const [files, setFiles] = useState<SubmissionFile[]>([]);
    const [busy, setBusy] = useState("");
    const [loaded, setLoaded] = useState(false);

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
    const fail = (err: any) =>
        toast({
            title: TOAST_TITLE_ERROR,
            description: err.message,
            variant: "destructive",
        });

    const upload = useMediaLit({
        signatureEndpoint: `${address.backend}/api/media/presigned`,
        access: "private",
    });

    const load = useCallback(async () => {
        try {
            const response = await graph(`query {
                mine: getMySubmission(lessonId: "${lessonId}")
                list: getActivitySubmissions(lessonId: "${lessonId}")
            }`);
            const my: Submission | null = response.mine;
            setMine(my);
            if (my) {
                setText(my.text ?? "");
                setFiles(my.files ?? []);
            }
            const list: Submission[] = response.list ?? [];
            setOthers(list);
        } catch {
            // Not signed in, or not allowed to see submissions: show only the instructions.
        }
        try {
            const response = await graph(
                `query { s: isCourseStaff(courseId: "${courseId}") }`,
            );
            setStaff(Boolean(response.s));
        } catch {
            /* not staff */
        }
        setLoaded(true);
    }, [graph, lessonId, courseId]);

    useEffect(() => {
        void load();
    }, [load]);

    const attach = async (list: FileList | null) => {
        if (!list) return;
        for (const file of Array.from(list)) {
            setBusy(`Uploading ${file.name}…`);
            try {
                const media = await upload.uploadFile(file, {
                    caption: file.name,
                });
                setFiles((previous) => [
                    ...previous,
                    {
                        mediaId: media.mediaId,
                        originalFileName: media.originalFileName,
                        mimeType: media.mimeType,
                        size: Number(media.size),
                    },
                ]);
            } catch (err: any) {
                fail(err);
            }
        }
        setBusy("");
    };

    const submit = async () => {
        setBusy("Handing in…");
        try {
            const response = await graph({
                query: `mutation ($l: String!, $t: String, $f: String) {
                    s: submitActivity(lessonId: $l, text: $t, files: $f)
                }`,
                variables: {
                    l: lessonId,
                    t: type === "file" ? "" : text,
                    f: JSON.stringify(
                        type === "text"
                            ? []
                            : files.map((file) => ({
                                  mediaId: file.mediaId,
                                  originalFileName: file.originalFileName,
                                  mimeType: file.mimeType,
                                  size: file.size,
                              })),
                    ),
                },
            });
            setMine(response.s);
            await load();
        } catch (err: any) {
            fail(err);
        }
        setBusy("");
    };

    const reply = async (
        submissionId: string,
        message: string,
        status?: Submission["status"],
        mark?: number | null,
    ) => {
        try {
            await graph({
                query: `mutation ($i: String!, $t: String, $s: String, $m: Float) {
                    f: addSubmissionFeedback(submissionId: $i, text: $t, status: $s, mark: $m)
                }`,
                variables: { i: submissionId, t: message, s: status, m: mark },
            });
            await load();
        } catch (err: any) {
            fail(err);
        }
    };

    const canHandIn = enrolled && !preview;
    const due = settings?.dueDate ? new Date(settings.dueDate) : null;

    return (
        <section className="my-4 space-y-6" data-testid="activity">
            {instructions && (
                <div className="isle-richtext">
                    <TextRenderer json={instructions} theme={theme} />
                </div>
            )}
            <div className="rounded-md border p-3 text-sm text-muted-foreground">
                {due && (
                    <p>
                        <strong className="text-foreground">Due:</strong>{" "}
                        {due.toLocaleString(DATE_LOCALE)}
                    </p>
                )}
                <p>
                    {type === "text" && "Write your answer."}
                    {type === "file" && "Attach a file."}
                    {type === "either" &&
                        "Write an answer, attach a file, or both."}{" "}
                    {visibility === "course"
                        ? "Everyone in this course can see what you hand in, once you have handed in yours. Only mentors can see feedback."
                        : "Only your mentors can see what you hand in."}
                </p>
            </div>

            {canHandIn && loaded && (
                <div className="space-y-3" data-testid="activity-form">
                    {mine && (
                        <div className="flex items-center gap-2 text-sm">
                            <StatusChip status={mine.status} />
                            <span className="text-muted-foreground">
                                Handed in {when(mine.updatedAt)}
                                {mine.version > 1 &&
                                    ` (version ${mine.version})`}
                            </span>
                        </div>
                    )}
                    {type !== "file" && (
                        <Textarea
                            aria-label="Your answer"
                            rows={6}
                            value={text}
                            placeholder="Write your answer here…"
                            onChange={(event) => setText(event.target.value)}
                        />
                    )}
                    {type !== "text" && (
                        <div className="space-y-2">
                            <input
                                type="file"
                                multiple
                                aria-label="Attach files"
                                disabled={!!busy}
                                onChange={(event) => {
                                    void attach(event.target.files);
                                    event.target.value = "";
                                }}
                            />
                            <ul className="space-y-1 text-sm">
                                {files.map((file) => (
                                    <li
                                        key={file.mediaId}
                                        className="flex items-center gap-2"
                                    >
                                        <Paperclip className="h-3 w-3" />
                                        {file.originalFileName}
                                        <button
                                            type="button"
                                            aria-label={`Remove ${file.originalFileName}`}
                                            onClick={() =>
                                                setFiles(
                                                    files.filter(
                                                        (f) =>
                                                            f.mediaId !==
                                                            file.mediaId,
                                                    ),
                                                )
                                            }
                                        >
                                            <X className="h-3 w-3" />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                    <Button type="button" onClick={submit} disabled={!!busy}>
                        {busy || (mine ? "Hand in again" : "Hand in")}
                    </Button>
                    {mine?.feedback?.length ? (
                        <div className="space-y-2" data-testid="my-feedback">
                            <h3 className="font-semibold">Feedback</h3>
                            {mine.feedback.map((item, i) => (
                                <blockquote
                                    key={i}
                                    className="rounded-md border-l-4 border-black bg-neutral-50 p-3 text-sm"
                                >
                                    <p className="whitespace-pre-wrap">
                                        {item.text}
                                    </p>
                                    <footer className="mt-1 text-xs text-muted-foreground">
                                        {item.authorName},{" "}
                                        {when(item.createdAt)}
                                    </footer>
                                </blockquote>
                            ))}
                        </div>
                    ) : null}
                </div>
            )}

            {!staff && others.length > 0 && (
                <div className="space-y-3" data-testid="course-submissions">
                    <h3 className="font-semibold">From your course</h3>
                    {others.map((item) => (
                        <article
                            key={item.submissionId}
                            className="rounded-md border p-3 text-sm"
                        >
                            <p className="font-medium">{item.userName}</p>
                            {item.text && (
                                <p className="mt-1 whitespace-pre-wrap">
                                    {item.text}
                                </p>
                            )}
                            <Files files={item.files} />
                        </article>
                    ))}
                </div>
            )}

            {staff && (
                <div className="space-y-3" data-testid="staff-submissions">
                    <h3 className="font-semibold">
                        Handed in ({others.length})
                    </h3>
                    {others.length === 0 && (
                        <p className="text-sm text-muted-foreground">
                            Nothing handed in yet.
                        </p>
                    )}
                    {others.map((item) => (
                        <StaffCard
                            key={item.submissionId}
                            item={item}
                            reply={reply}
                        />
                    ))}
                </div>
            )}
        </section>
    );
}

export function StaffCard({
    item,
    reply,
}: {
    item: Submission;
    reply: (
        id: string,
        message: string,
        status?: Submission["status"],
        mark?: number | null,
    ) => Promise<void>;
}) {
    const [message, setMessage] = useState("");
    const [mark, setMark] = useState(
        item.mark === null || item.mark === undefined ? "" : String(item.mark),
    );
    const markChanged =
        !!item.assessment &&
        mark !==
            (item.mark === null || item.mark === undefined
                ? ""
                : String(item.mark));
    const send = async (status?: Submission["status"]) => {
        // Only send the mark if it was changed here; an empty box clears it.
        await reply(
            item.submissionId,
            message,
            status,
            markChanged
                ? mark.trim() === ""
                    ? null
                    : Number(mark)
                : undefined,
        );
        setMessage("");
    };
    return (
        <article
            className="space-y-2 rounded-md border p-3 text-sm"
            data-testid="staff-submission"
        >
            <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{item.userName}</span>
                {item.userEmail && (
                    <span className="text-muted-foreground">
                        {item.userEmail}
                    </span>
                )}
                <StatusChip status={item.status} />
                <span className="text-xs text-muted-foreground">
                    {when(item.updatedAt)}
                    {item.version > 1 && ` · version ${item.version}`}
                </span>
            </div>
            {item.text && <p className="whitespace-pre-wrap">{item.text}</p>}
            <Files files={item.files} />
            {item.feedback.map((f, i) => (
                <blockquote
                    key={i}
                    className="rounded-md border-l-4 border-black bg-neutral-50 p-2"
                >
                    <p className="whitespace-pre-wrap">{f.text}</p>
                    <footer className="text-xs text-muted-foreground">
                        {f.authorName}, {when(f.createdAt)}
                    </footer>
                </blockquote>
            ))}
            <Textarea
                aria-label={`Feedback for ${item.userName}`}
                rows={3}
                value={message}
                placeholder="Write feedback…"
                onChange={(event) => setMessage(event.target.value)}
            />
            {item.assessment && (
                <label className="flex items-center gap-2 text-xs">
                    Mark for {item.assessment.title}
                    <input
                        type="number"
                        min={0}
                        max={item.assessment.maxMark}
                        step="any"
                        value={mark}
                        onChange={(event) => setMark(event.target.value)}
                        className="w-20 rounded-md border border-black px-2 py-1 text-sm"
                        aria-label={`Mark for ${item.userName}`}
                    />
                    out of {item.assessment.maxMark}
                    <span className="text-muted-foreground">
                        {item.mark !== null && item.mark !== undefined
                            ? item.markReleased
                                ? "(released to the student)"
                                : "(not yet released: use the Marks page)"
                            : ""}
                    </span>
                </label>
            )}
            <div className="flex flex-wrap gap-2">
                <Button
                    type="button"
                    size="sm"
                    disabled={!message.trim() && !markChanged}
                    onClick={() => send()}
                >
                    Send feedback
                </Button>
                <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="border-black bg-white text-black hover:bg-neutral-200 hover:text-black"
                    onClick={() => send("done")}
                >
                    Mark done
                </Button>
                <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="border-black bg-white text-black hover:bg-neutral-200 hover:text-black"
                    onClick={() => send("needs-work")}
                >
                    Needs more work
                </Button>
            </div>
        </article>
    );
}
