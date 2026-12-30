import mongoose from "mongoose";

/**
 * An event the site's owner sets up in Isle Courseware's Calendar page.
 * `start`/`end` are wall-clock times ("YYYY-MM-DDTHH:mm", or "YYYY-MM-DD" when `allDay`) in the event's own time zone `tz`.
 * `visibility`: "public" (everyone, and other websites), "invited" (only signed-in people whose email is in `invites`, and the
 * person who made it), "personal" (only `ownerId`, the person who made it). Only public events ever leave Isle Courseware.
 */
export interface SiteEvent {
    domain: mongoose.Types.ObjectId;
    eventId: string;
    title: string;
    start: string;
    end?: string;
    allDay: boolean;
    tz: string;
    place?: string;
    link?: string;
    description?: string;
    region?: string;
    disciplines: string[];
    status: "published" | "draft" | "cancelled";
    visibility: "public" | "invited" | "personal";
    invites: string[];
    ownerId?: string;
}

const SiteEventSchema = new mongoose.Schema<SiteEvent>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        eventId: { type: String, required: true },
        title: { type: String, required: true },
        start: { type: String, required: true },
        end: { type: String },
        allDay: { type: Boolean, default: false },
        tz: { type: String, default: "UTC" },
        place: { type: String },
        link: { type: String },
        description: { type: String },
        region: { type: String },
        disciplines: { type: [String], default: [] },
        status: { type: String, enum: ["published", "draft", "cancelled"], default: "published" },
        visibility: { type: String, enum: ["public", "invited", "personal"], default: "public" },
        invites: { type: [String], default: [] },
        ownerId: { type: String },
    },
    { timestamps: true },
);
SiteEventSchema.index({ domain: 1, eventId: 1 }, { unique: true });

export default (mongoose.models.SiteEvent as mongoose.Model<SiteEvent>) ||
    mongoose.model<SiteEvent>("SiteEvent", SiteEventSchema);
