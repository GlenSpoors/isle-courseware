import mongoose from "mongoose";

/** A calendar kept elsewhere, shown to signed-in people beside this site's events. */
export interface OutsideCalendar {
    name: string;
    url: string;
}
/** A link this site adds to its own menus. */
export interface MenuLink {
    label: string;
    url: string;
    // everyone who is signed in, the people who manage the site, or the people named (email addresses)
    who: "signedin" | "managers" | "people";
    people: string[];
}
/** The Connections page of one site. */
export interface Connection {
    domain: mongoose.Types.ObjectId;
    calendars: OutsideCalendar[];
    links: MenuLink[];
}

const ConnectionSchema = new mongoose.Schema<Connection>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
        calendars: { type: [new mongoose.Schema({ name: String, url: String }, { _id: false })], default: [] },
        links: { type: [new mongoose.Schema({ label: String, url: String, who: String, people: [String] }, { _id: false })], default: [] },
    },
    { timestamps: true },
);

export default (mongoose.models.Connection as mongoose.Model<Connection>) || mongoose.model<Connection>("Connection", ConnectionSchema);
