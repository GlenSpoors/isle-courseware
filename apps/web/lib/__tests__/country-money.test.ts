import {
    COUNTRIES,
    countryOf,
    deliveryCountries,
    formatMoney,
    planPriceText,
    roundMoney,
    taxIncluded,
    taxOf,
} from "@courselit/utils";

describe("money", () => {
    it("rounds to the cent, without -0", () => {
        expect(roundMoney(0.1 + 0.2)).toBe(0.3);
        expect(Object.is(roundMoney(-0.001), 0)).toBe(true);
    });

    it("says whose dollars they are", () => {
        expect(formatMoney(12.5, "aud")).toBe("A$12.50");
        expect(formatMoney(12.5, "AUD")).toBe("A$12.50");
        expect(formatMoney(12.5, "usd")).toBe("12.50 USD");
    });

    it("writes what a plan costs", () => {
        expect(planPriceText({ type: "free" }, "aud")).toBe("Free");
        expect(planPriceText({ type: "onetime", oneTimeAmount: 20 }, "aud")).toBe("A$20.00 once");
        expect(planPriceText({ type: "emi", emiAmount: 10, emiTotalInstallments: 3 }, "aud")).toBe("A$10.00 × 3");
        expect(planPriceText({ type: "SUBSCRIPTION", subscriptionYearlyAmount: 80 }, "gbp")).toBe("80.00 GBP a year");
        expect(planPriceText({ type: "subscription", subscriptionMonthlyAmount: 5 }, "aud")).toBe("A$5.00 a month");
    });
});

describe("the country a business sells from", () => {
    it("is Australia until one is chosen", () => {
        expect(countryOf(undefined).code).toBe("AU");
        expect(countryOf({ country: "" }).businessNumber).toBe("ABN");
        expect(countryOf({ country: "GB" }).name).toBe("the United Kingdom");
    });

    it("has tax in its prices only when the business is registered and the country has one", () => {
        expect(taxOf({ businessGst: false })).toBeNull();
        expect(taxOf({ businessGst: true })?.name).toBe("GST");
        expect(taxOf({ businessGst: true, country: "US" })).toBeNull();
    });

    it("works out the tax inside a price", () => {
        const of = (country: string, amount: number) => taxIncluded(amount, taxOf({ country, businessGst: true }));
        expect(of("AU", 110)).toBe(10);
        expect(of("AU", 24.95)).toBe(2.27);
        expect(of("NZ", 115)).toBe(15);
        expect(of("GB", 120)).toBe(20);
        expect(taxIncluded(110, null)).toBe(0);
    });

    it("posts at home only, or home first and overseas once each", () => {
        expect(deliveryCountries("AU", false)).toEqual(["AU"]);
        const world = deliveryCountries("NZ", true);
        expect(world[0]).toBe("NZ");
        expect(new Set(world).size).toBe(world.length);
        expect(COUNTRIES.every((c) => /^[A-Z]{2}$/.test(c.code))).toBe(true);
    });
});
