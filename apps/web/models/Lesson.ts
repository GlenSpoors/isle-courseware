import {
    Media,
    Quiz,
    TextEditorContent,
    ScormContent,
} from "@courselit/common-models";
import { generateUniqueId } from "@courselit/utils";
import mongoose from "mongoose";
import constants from "../config/constants";
import MediaSchema from "./Media";
const {
    text,
    video,
    audio,
    pdf,
    quiz,
    file,
    embed,
    scorm,
    unit,
    carousel,
    activity,
    software,
    live,
} = constants;

export interface Lesson {
    id: mongoose.Types.ObjectId;
    domain: mongoose.Types.ObjectId;
    lessonId: string;
    title: string;
    type:
        | typeof text
        | typeof video
        | typeof audio
        | typeof pdf
        | typeof quiz
        | typeof file
        | typeof embed
        | typeof scorm
        | typeof unit
        | typeof carousel
        | typeof activity
        | typeof software
        | typeof live;
    // For a unit: { parts: string[] }, the lessonIds of its parts in order.
    content?:
        | Quiz
        | TextEditorContent
        | ScormContent
        | { value: string }
        | { parts: string[] };
    media?: Media;
    downloadable: boolean;
    creatorId: string;
    courseId: string;
    requiresEnrollment: boolean;
    published: boolean;
    groupId: string;
    parentLessonId?: string;
    // JSON LessonStyle; the update API takes it as text.
    style?: any;
    // JSON ActivitySettings; the update API takes it as text.
    activity?: any;
    // Plain text transcript of a video or audio.
    transcript?: string;
}

const LessonSchema = new mongoose.Schema<Lesson>({
    domain: { type: mongoose.Schema.Types.ObjectId, required: true },
    lessonId: { type: String, required: true, default: generateUniqueId },
    title: { type: String, required: true },
    type: {
        type: String,
        required: true,
        enum: [
            text,
            video,
            audio,
            pdf,
            quiz,
            file,
            embed,
            scorm,
            unit,
            carousel,
            activity,
            software,
            live,
        ],
    },
    content: { type: mongoose.Schema.Types.Mixed, default: {} },
    media: MediaSchema,
    downloadable: { type: Boolean, default: false },
    creatorId: { type: String, required: true },
    courseId: { type: String, required: true },
    requiresEnrollment: { type: Boolean, default: true },
    published: { type: Boolean, required: true, default: false },
    groupId: { type: String, required: true },
    parentLessonId: { type: String },
    style: { type: mongoose.Schema.Types.Mixed },
    activity: { type: mongoose.Schema.Types.Mixed },
    transcript: { type: String },
});

export default (mongoose.models.Lesson ||
    mongoose.model("Lesson", LessonSchema)) as any;
