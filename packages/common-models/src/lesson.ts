import { Media } from "./media";
import { LessonType } from "./lesson-type";
import type { Quiz } from "./quiz";
import type { TextEditorContent } from "./text-editor-content";
import type { ScormContent } from "./scorm-content";

/**
 * How a lesson (or session) is laid out and styled. Anything left out falls back
 * to the course or site default.
 */
export interface LessonStyle {
    // Width of the reading column.
    width?: "narrow" | "standard" | "wide" | "full";
    // White space, in pixels.
    paddingX?: number;
    paddingTop?: number;
    paddingBottom?: number;
    // Text.
    fontFamily?: string;
    fontSize?: number;
    lineHeight?: number;
}

export interface ActivitySettings {
    // What a student can hand in.
    submissionType?: "text" | "file" | "either";
    // Who can see a submission besides its author and the mentors.
    visibility?: "mentors" | "course";
    // ISO date-time; shown to students and (later) added to their calendar.
    dueDate?: string;
}

export default interface Lesson {
    lessonId: string;
    title: string;
    type: LessonType;
    content: Quiz | TextEditorContent | ScormContent | { value: string };
    requiresEnrollment: boolean;
    courseId: string;
    groupId: string;
    // Set on a part of a unit: the lessonId of the unit that holds it.
    parentLessonId?: string;
    // For a unit, in lesson lists: the lessonIds of its parts, in order.
    parts?: string[];
    style?: LessonStyle;
    // For an activity: how students hand it in and who sees it.
    activity?: ActivitySettings;
    // For a video or audio: its transcript (plain text, lines may start with m:ss).
    transcript?: string;
    downloadable: boolean;
    published: boolean;
    media?: Partial<Media>;
    prevLesson?: string;
    nextLesson?: string;
    // Opened without its words: this person's copy of them can't be made just now.
    notReady?: boolean;
}
