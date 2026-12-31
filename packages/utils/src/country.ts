import { roundMoney } from "./money";

/** What the program needs to know about the country a business sells from. To add a country, add a row to COUNTRIES. */
export interface Country {
    // Two-letter ISO code, as in delivery addresses.
    code: string;
    // As it reads in "Postage within …".
    name: string;
    // What the business's registration number is called on an invoice.
    businessNumber: string;
    // The sales tax included in prices. Absent where prices are not given with tax included.
    tax?: {
        name: string;
        percent: number;
        invoice: string;
        creditNote: string;
    };
}

export const COUNTRIES: Country[] = [
    {
        code: "AU",
        name: "Australia",
        businessNumber: "ABN",
        tax: {
            name: "GST",
            percent: 10,
            invoice: "Tax invoice",
            creditNote: "Adjustment note (credit note)",
        },
    },
    {
        code: "NZ",
        name: "New Zealand",
        businessNumber: "GST number",
        tax: {
            name: "GST",
            percent: 15,
            invoice: "Tax invoice",
            creditNote: "Credit note",
        },
    },
    {
        code: "GB",
        name: "the United Kingdom",
        businessNumber: "VAT number",
        tax: {
            name: "VAT",
            percent: 20,
            invoice: "VAT invoice",
            creditNote: "Credit note",
        },
    },
    {
        code: "IE",
        name: "Ireland",
        businessNumber: "VAT number",
        tax: {
            name: "VAT",
            percent: 23,
            invoice: "VAT invoice",
            creditNote: "Credit note",
        },
    },
    { code: "US", name: "the United States", businessNumber: "Tax ID" },
    { code: "CA", name: "Canada", businessNumber: "Business number" },
];

type SellerSettings =
    | { country?: string | null; businessGst?: boolean | null }
    | null
    | undefined;

/** The country the business sells from (Settings, Payment). Sites that never chose one are Australian. */
export const countryOf = (settings: SellerSettings): Country =>
    COUNTRIES.find((c) => c.code === settings?.country) ?? COUNTRIES[0];

/** The tax included in this site's prices, or null when the business is not registered for one. */
export const taxOf = (settings: SellerSettings) =>
    (settings?.businessGst && countryOf(settings).tax) || null;

/** The tax inside a tax-inclusive amount, to the cent (10% GST is one eleventh of the price). */
export const taxIncluded = (
    amount: number,
    tax: { percent: number } | null,
) => (tax ? roundMoney(amount / ((100 + tax.percent) / tax.percent)) : 0);

// Where a business that posts overseas sends to, as well as its own country.
const OVERSEAS = [
    "AU",
    "NZ",
    "US",
    "CA",
    "GB",
    "IE",
    "DE",
    "FR",
    "NL",
    "SG",
    "JP",
];

/** The countries a delivery address may be in: home only, or home and overseas. */
export const deliveryCountries = (home: string, overseas: boolean) =>
    overseas ? [home, ...OVERSEAS.filter((c) => c !== home)] : [home];

/** How dates and large numbers are written on every page and email: day, month, year. */
export const DATE_LOCALE = "en-AU";
