/** Rounds an amount of money to the cent. Sums of prices drift (0.1 + 0.2), so round after every sum. "+ 0" turns -0 into 0. */
export const roundMoney = (amount: number) =>
    Math.round(amount * 100) / 100 + 0;

/**
 * An amount with no doubt about whose dollars they are: "A$12.50" for Australian dollars, "12.50 USD" for any other
 * currency. For emails, invoices and the owner's pages; shop pages show the plain symbol.
 */
export function formatMoney(amount: number, currency: string | undefined) {
    const code = (currency || "").toUpperCase();
    const figure = roundMoney(Number(amount) || 0).toFixed(2);
    return code === "AUD" ? `A$${figure}` : `${figure} ${code}`.trim();
}
