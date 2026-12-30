"use client";

import { useContext } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { AddressContext } from "@components/contexts";
import type {
    ActivitySettings,
    Lesson,
    TextEditorContent,
} from "@courselit/common-models";
import { Editor, emptyDoc as TextEditorEmptyDoc } from "@courselit/text-editor";

interface Props {
    lesson: Partial<Lesson>;
    onContentChange: (content: any) => void;
    onLessonChange: (updates: Partial<Lesson>) => void;
}

// <input type="datetime-local"> works in local time without a zone.
const toLocalInput = (iso?: string) => {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const select =
    "h-9 rounded-md border border-black bg-white px-2 text-sm text-black";

/**
 * An activity: instructions (rich text), what students may hand in, who can see it,
 * and an optional due date.
 */
export function ActivityEditor({ lesson, onContentChange, onLessonChange }: Props) {
    const address = useContext(AddressContext);
    const settings: ActivitySettings = lesson.activity ?? {};
    const set = (updates: Partial<ActivitySettings>) =>
        onLessonChange({ activity: { ...settings, ...updates } });

    return (
        <div className="space-y-4" data-testid="activity-editor">
            <div className="space-y-2">
                <Label>Instructions</Label>
                <Editor
                    initialContent={
                        (lesson.content as TextEditorContent)?.type === "doc"
                            ? (lesson.content as any)
                            : TextEditorEmptyDoc
                    }
                    onChange={(state: any) => onContentChange(state)}
                    url={address.backend}
                    placeholder="What should students do? Describe the task and what a good answer looks like."
                />
            </div>
            <div className="flex flex-wrap items-end gap-4">
                <div className="space-y-1">
                    <Label htmlFor="activity-type">Students hand in</Label>
                    <select
                        id="activity-type"
                        className={select}
                        value={settings.submissionType ?? "either"}
                        onChange={(event) =>
                            set({
                                submissionType: event.target
                                    .value as ActivitySettings["submissionType"],
                            })
                        }
                    >
                        <option value="either">Text, a file, or both</option>
                        <option value="text">Text only</option>
                        <option value="file">A file only</option>
                    </select>
                </div>
                <div className="space-y-1">
                    <Label htmlFor="activity-visibility">Who can see it</Label>
                    <select
                        id="activity-visibility"
                        className={select}
                        value={settings.visibility ?? "mentors"}
                        onChange={(event) =>
                            set({
                                visibility: event.target
                                    .value as ActivitySettings["visibility"],
                            })
                        }
                    >
                        <option value="mentors">Mentors only</option>
                        <option value="course">
                            Shared with the course (after handing in)
                        </option>
                    </select>
                </div>
                <div className="space-y-1">
                    <Label htmlFor="activity-due">Due (optional)</Label>
                    <Input
                        id="activity-due"
                        type="datetime-local"
                        className="w-56"
                        value={toLocalInput(settings.dueDate)}
                        onChange={(event) =>
                            set({
                                dueDate: event.target.value
                                    ? new Date(event.target.value).toISOString()
                                    : undefined,
                            })
                        }
                    />
                </div>
            </div>
        </div>
    );
}
