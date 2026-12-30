import { pickedNow, shuffled } from "../shuffle-order";

describe("the shuffled order", () => {
    it("has every track once, starting with the one playing", () => {
        for (let i = 0; i < 50; i++) {
            const order = shuffled(9, 4);
            expect(order[0]).toBe(4);
            expect([...order].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
        }
        expect(shuffled(5)).toHaveLength(5);
        expect(shuffled(0)).toEqual([]);
    });
    it("starts with any track when nothing has played", () => {
        const firsts = new Set(Array.from({ length: 300 }, () => shuffled(4)[0]));
        expect(firsts.size).toBe(4);
    });
    it("goes on after a track someone picked", () => {
        expect(pickedNow([2, 0, 3, 1], 0, 1)).toEqual([2, 0, 1, 3]);
        expect(pickedNow([2, 0, 3, 1], 3, 2)).toEqual([0, 3, 2, 1]);
        expect(pickedNow([2, 0, 1], 0, 0)).toEqual([2, 0, 1]);
    });
});
