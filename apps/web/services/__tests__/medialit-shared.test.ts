/**
 * @jest-environment node
 */
import { MediaLit } from "medialit";
import SharedMedia from "@/models/SharedMedia";

jest.mock("medialit", () => ({ MediaLit: jest.fn() }));
jest.mock("@/models/SharedMedia", () => ({ __esModule: true, default: { exists: jest.fn() } }));

describe("deleting a file", () => {
    const del = jest.fn();
    beforeEach(() => {
        jest.clearAllMocks();
        (MediaLit as jest.Mock).mockImplementation(function (this: any) {
            this.delete = del;
        });
    });
    it("goes ahead for a file used in one place", async () => {
        (SharedMedia.exists as jest.Mock).mockResolvedValue(null);
        const { deleteMedia } = await import("../medialit");
        await deleteMedia("solo");
        expect(del).toHaveBeenCalledWith("solo");
    });
    it("never happens for a picture chosen from the library: it stays for the other places that use it", async () => {
        (SharedMedia.exists as jest.Mock).mockResolvedValue({ _id: "x" });
        const { deleteMedia } = await import("../medialit");
        expect(await deleteMedia("shared")).toBe(true);
        expect(del).not.toHaveBeenCalled();
    });
});
