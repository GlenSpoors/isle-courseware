/**
 * Who sees an event of the Calendar page (everyone, invited people, only its maker), how it is labelled.
 */
jest.mock("@/models/SiteEvent", () => ({}));
jest.mock("mongoose", () => ({}));
jest.mock("@courselit/common-logic", () => ({ dataName: () => "isle" }));

import { cleanEvent, cleanInvites, eventLabel, presentEvent, presentOwnEvent } from "../site-events";

describe("event visibility", () => {
    const base = { title: "Crit night", start: "2027-03-04T19:00", tz: "Australia/Perth" };

    it("is public unless told otherwise, and only invitation events keep addresses", () => {
        expect(cleanEvent(base).visibility).toBe("public");
        expect(cleanEvent({ ...base, visibility: "nonsense" }).visibility).toBe("public");
        expect(cleanEvent({ ...base, visibility: "personal", invites: "a@b.co" })).toMatchObject({ visibility: "personal", invites: [] });
        expect(cleanEvent({ ...base, visibility: "invited", invites: "A@B.co, c@d.org\nnot-an-email a@b.co" })).toMatchObject({
            visibility: "invited",
            invites: ["a@b.co", "c@d.org"],
        });
        expect(cleanInvites(["x@y.z", "", "bad"])).toEqual(["x@y.z"]);
    });

    it("never puts who is invited into the public shape", () => {
        const row = { eventId: "e1", ...base, visibility: "invited", invites: ["a@b.co"], ownerId: "u1", status: "published" };
        expect(JSON.stringify(presentEvent(row))).not.toMatch(/a@b\.co|u1|invited/);
        expect(presentOwnEvent(row)).toMatchObject({ visibility: "invited", invites: ["a@b.co"] });
    });

    it("says where an event is from and who sees it", () => {
        expect(eventLabel({ visibility: "public" }, "Example Members")).toBe("Example Members");
        expect(eventLabel({}, "Example Members")).toBe("Example Members");
        expect(eventLabel({ visibility: "invited" }, "Example Members")).toBe("Example Members · by invitation");
        expect(eventLabel({ visibility: "personal" }, "Example Members")).toBe("Example Members · only you");
    });
});
