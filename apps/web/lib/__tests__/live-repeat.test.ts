import {
    currentOccurrence,
    describeRepeat,
    sessionOccurrences,
} from "@courselit/utils";

const far = { horizon: Date.UTC(2030, 0, 1) };
const dates = (session: any) =>
    sessionOccurrences(session, far).map((o) => o.date);

describe("repeating live sessions", () => {
    // 7pm Sydney on Sat 28 March 2026 is 08:00 UTC (daylight saving), and 09:00 UTC after it ends.
    const weekly = {
        startsAt: "2026-03-28T08:00:00.000Z",
        durationMinutes: 90,
        timezone: "Australia/Sydney",
        repeat: { every: "week", count: 4 },
        skip: ["2026-04-04"],
    } as any;

    it("keeps the clock time across daylight saving and skips a date that counts", () => {
        const all = sessionOccurrences(weekly, far);
        expect(all.map((o) => o.date)).toEqual([
            "2026-03-28",
            "2026-04-11",
            "2026-04-18",
        ]);
        expect(all.map((o) => o.start.toISOString())).toEqual([
            "2026-03-28T08:00:00.000Z",
            "2026-04-11T09:00:00.000Z",
            "2026-04-18T09:00:00.000Z",
        ]);
        expect(all[0].end.getTime() - all[0].start.getTime()).toBe(90 * 60000);
    });

    it("repeats monthly on the first Tuesday until a date", () => {
        expect(
            dates({
                startsAt: "2026-01-06T10:00:00.000Z",
                timezone: "Australia/Brisbane",
                repeat: { every: "month", by: "weekday", until: "2026-05-31" },
            }),
        ).toEqual([
            "2026-01-06",
            "2026-02-03",
            "2026-03-03",
            "2026-04-07",
            "2026-05-05",
        ]);
    });

    it("skips months without a 31st", () => {
        expect(
            dates({
                startsAt: "2026-01-31T00:00:00Z",
                timezone: "UTC",
                repeat: { every: "month", count: 3 },
            }),
        ).toEqual(["2026-01-31", "2026-03-31", "2026-05-31"]);
    });

    it("gives the single date of a session that does not repeat", () => {
        expect(dates({ startsAt: "2026-02-01T00:00:00Z" })).toEqual([
            "2026-02-01",
        ]);
        expect(dates({})).toEqual([]);
    });

    it("shows the date in progress or next, or the last when over", () => {
        expect(currentOccurrence(weekly, Date.parse("2026-04-12T00:00:00Z"))!.date).toBe("2026-04-18");
        expect(currentOccurrence(weekly, Date.parse("2027-01-01T00:00:00Z"))!.date).toBe("2026-04-18");
    });

    it("describes a repeat in words", () => {
        expect(
            describeRepeat({
                startsAt: "2026-01-06T10:00:00.000Z",
                timezone: "Australia/Brisbane",
                repeat: { every: "month", by: "weekday", until: "2026-05-31" },
            } as any),
        ).toBe("Every month (first Tuesday) until 31 May 2026");
        expect(describeRepeat(weekly)).toBe("Every week, 4 times");
    });
});
