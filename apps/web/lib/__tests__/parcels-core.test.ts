import { addressKey, parcelMessage, parcelMessageHtml, PAY_LINK, postageDifference, splitRefund } from "../parcels-core";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

describe("parcels", () => {
    it("matches addresses whatever the case, spaces and punctuation", () => {
        const a = { name: "Jo Bloggs", line1: "12 High St.", city: "Fremantle", postalCode: "6160", country: "AU" };
        expect(addressKey(a)).toBe(addressKey({ ...a, name: "jo  bloggs", line1: "12 high st" }));
        expect(addressKey(a)).not.toBe(addressKey({ ...a, line1: "14 High St" }));
        expect(addressKey({})).toBe("");
        expect(addressKey(null)).toBe("");
    });

    it("works out the difference to the cent", () => {
        expect(postageDifference(12.5, 25)).toBe(-12.5);
        expect(postageDifference(30.1, 15.05)).toBe(15.05);
        expect(postageDifference(0.3, 0.1 + 0.2)).toBe(0);
    });

    it("splits a refund over the payments that carried postage, never more than each had", () => {
        const pays = [
            { invoiceId: "a", postage: 10, refundable: 50 },
            { invoiceId: "b", postage: 15, refundable: 50 },
            { invoiceId: "c", postage: 0, refundable: 50 },
        ];
        expect(splitRefund(12, pays)).toEqual([{ invoiceId: "b", amount: 12 }]);
        expect(splitRefund(20, pays)).toEqual([
            { invoiceId: "b", amount: 15 },
            { invoiceId: "a", amount: 5 },
        ]);
        // More than the postage paid: nothing (the caller refuses).
        expect(splitRefund(30, pays)).toEqual([]);
        // What is left of a payment after earlier refunds caps it.
        expect(splitRefund(10, [{ invoiceId: "a", postage: 10, refundable: 4 }])).toEqual([]);
    });

    it("suggests words for each case", () => {
        const base = { currency: "aud", name: "Jo", site: "Example Media", paid: 20 };
        const combine = parcelMessage({ ...base, items: ["Book", "Print", "Mug"], parcels: 1, postage: 12, action: "refund" });
        expect(combine.subject).toBe("Your orders are going in one parcel");
        expect(combine.message).toContain("Book, Print and Mug");
        expect(combine.message).toContain("refunded the difference of A$8.00");
        const split = parcelMessage({ ...base, items: ["Big canvas"], parcels: 3, postage: 35.5, action: "ask" });
        expect(split.subject).toBe("Your order is going in 3 parcels: extra postage");
        expect(split.message).toContain("A$15.50 more postage is needed");
        expect(split.message).toContain(PAY_LINK);
        const covered = parcelMessage({ ...base, items: ["Big canvas"], parcels: 2, postage: 30, action: "none" });
        expect(covered.message).toContain("nothing more to pay");
        expect(covered.message).not.toContain(PAY_LINK);
    });

    it("turns the owner's words into safe HTML with the payment button where the marker is", () => {
        const html = parcelMessageHtml(`Hi <b>Jo</b>,\n\nPay here:\n\n${PAY_LINK}\n\nThanks`, "https://x.test/api/postage/p1?token=abc&x=1", esc);
        expect(html).toContain("Hi &lt;b&gt;Jo&lt;/b&gt;,");
        expect(html).toContain('href="https://x.test/api/postage/p1?token=abc&amp;x=1"');
        expect(html.indexOf("Pay the extra postage")).toBeLessThan(html.indexOf("Thanks"));
        // No marker: the button goes at the end.
        expect(parcelMessageHtml("Hello", "https://x.test/p", esc)).toMatch(/Hello.*Pay the extra postage/);
        // No link: no button.
        expect(parcelMessageHtml(`Hello ${PAY_LINK}`, "", esc)).not.toContain("Pay the extra postage");
    });
});
