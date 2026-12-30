/** The time zone of the business that runs the site, for dates on invoices, refunds and orders: BUSINESS_TIME_ZONE, else UTC. */
export const businessTimeZone = (): string => {
    const zone = process.env.BUSINESS_TIME_ZONE || "UTC";
    try {
        new Intl.DateTimeFormat("en", { timeZone: zone });
        return zone;
    } catch {
        return "UTC";
    }
};
