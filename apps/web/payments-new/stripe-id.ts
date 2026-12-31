/** Stripe names another of its records either by its id or as the whole record: this gives the id. */
export const stripeId = (
    ref: string | { id: string } | null | undefined,
): string | undefined => (typeof ref === "string" ? ref : ref?.id) || undefined;
