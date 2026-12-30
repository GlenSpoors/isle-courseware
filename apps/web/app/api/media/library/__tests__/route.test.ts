/**
 * @jest-environment node
 */
import { NextRequest } from "next/server";
import Domain from "@models/Domain";
import User from "@models/User";
import SharedMedia from "@/models/SharedMedia";
import { auth } from "@/auth";
import { MediaLit } from "medialit";
import { UIConstants } from "@courselit/common-models";

jest.mock("@models/Domain");
jest.mock("@models/User");
jest.mock("@/models/SharedMedia", () => ({ __esModule: true, default: { updateOne: jest.fn(), exists: jest.fn() } }));
jest.mock("@/auth", () => ({ auth: { api: { getSession: jest.fn() } } }));
jest.mock("medialit", () => ({ MediaLit: jest.fn() }));

const domain = { _id: "d1", name: "school" };
const req = (url = "https://x/api/media/library", body?: any) =>
    ({
        headers: { get: (n: string) => (n === "domain" ? "school" : null) },
        nextUrl: new URL(url),
        json: async () => body ?? {},
    }) as unknown as NextRequest;
const asUser = (permissions: string[]) => {
    (auth.api.getSession as unknown as jest.Mock).mockResolvedValue({ user: { email: "a@b.c" } });
    (User.findOne as jest.Mock).mockResolvedValue({ userId: "u", permissions });
};
const pic = (id: string, over: any = {}) => ({ mediaId: id, access: "public", mimeType: "image/png", group: "school", originalFileName: id + ".png", thumbnail: "t", ...over });

describe("the picture library", () => {
    const list = jest.fn();
    const get = jest.fn();
    beforeEach(() => {
        jest.clearAllMocks();
        (Domain.findOne as jest.Mock).mockResolvedValue(domain);
        (MediaLit as jest.Mock).mockImplementation(function (this: any) {
            this.list = list;
            this.get = get;
        });
    });

    it("is closed to people who are not signed in", async () => {
        (auth.api.getSession as unknown as jest.Mock).mockResolvedValue(null);
        const { GET } = await import("../route");
        expect((await GET(req())).status).toBe(401);
    });

    it("is closed to ordinary members, who can only upload", async () => {
        asUser([UIConstants.permissions.manageMedia]);
        const { GET, POST } = await import("../route");
        expect((await GET(req())).status).toBe(403);
        expect((await POST(req("https://x/api/media/library", { mediaId: "a" }))).status).toBe(403);
    });

    it("lists only this site's public pictures to people who edit content", async () => {
        asUser([UIConstants.permissions.manageCourse]);
        list.mockResolvedValue([pic("a"), pic("b", { access: "private" }), pic("c", { mimeType: "video/mp4" }), pic("d", { group: "other" })]);
        const { GET } = await import("../route");
        const res = await GET(req());
        const body = await res.json();
        expect(body.items.map((i: any) => i.mediaId)).toEqual(["a"]);
        expect(list).toHaveBeenCalledWith(1, 24, { access: "public", group: "school" });
    });

    it("marks a chosen picture as shared, and refuses anything that is not one of the site's public pictures", async () => {
        asUser([UIConstants.permissions.manageSite]);
        const { POST } = await import("../route");
        get.mockResolvedValue(pic("a"));
        const ok = await POST(req("https://x/api/media/library", { mediaId: "a" }));
        expect(ok.status).toBe(200);
        expect(SharedMedia.updateOne).toHaveBeenCalledTimes(1);
        get.mockResolvedValue(pic("b", { access: "private" }));
        expect((await POST(req("https://x/api/media/library", { mediaId: "b" }))).status).toBe(403);
        expect(SharedMedia.updateOne).toHaveBeenCalledTimes(1);
    });
});
