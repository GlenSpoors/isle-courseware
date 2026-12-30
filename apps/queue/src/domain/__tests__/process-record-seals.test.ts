/**
 * @jest-environment node
 */
import { timestampServers } from "../process-record-seals";

// The real log writes to the database, which this test has none of.
jest.mock("../../logger", () => ({ logger: { warn: jest.fn() } }));
jest.mock("../../observability/posthog", () => ({
    captureError: jest.fn(),
    getDomainId: jest.fn(),
}));

describe("which time-stamping services are asked", () => {
    it("uses two public ones unless told otherwise", () => {
        expect(timestampServers("")).toHaveLength(2);
        expect(timestampServers(undefined)).toHaveLength(2);
    });

    it("takes the owner's list, or none", () => {
        expect(timestampServers("off")).toEqual([]);
        expect(
            timestampServers("https://a.example/tsr, http://b.example"),
        ).toEqual(["https://a.example/tsr", "http://b.example"]);
        expect(timestampServers("nonsense")).toEqual([]);
    });
});
