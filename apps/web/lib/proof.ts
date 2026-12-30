/**
 * Proof approval for physical items: no product goes on sale until a proof copy has been ordered, checked and approved.
 * Status: draft -> proof_ordered -> approved -> live. Only "live" can be bought. It is opt-in per product (`tracked`), so
 * products made before this existed carry on selling. Changing the printer or the print file takes an approved or live
 * product back to "proof_ordered": the new setup needs a new proof.
 */
export const PROOF_STATUSES = ["draft", "proof_ordered", "approved", "live"] as const;
export type ProofStatus = (typeof PROOF_STATUSES)[number];

export const PROOF_CHECKS: { key: string; label: string }[] = [
    { key: "colour", label: "Colour matches your screen" },
    { key: "sharpness", label: "Sharp (300 ppi at print size)" },
    { key: "trim", label: "Trim, bleed and margins" },
    { key: "material", label: "Paper or material quality" },
    { key: "binding", label: "Binding" },
    { key: "playback", label: "CD playback, disc print and inlay fit" },
    { key: "packaging", label: "Packaging, delivery days and total cost including shipping" },
];

export type CheckResult = "ok" | "na" | "";

export interface ProofDetails {
    tracked: boolean;
    status: ProofStatus;
    // key -> "ok" (passed), "na" (does not apply to this product) or "" (not checked yet)
    checks: Record<string, CheckResult>;
    orderedAt?: string;
    approvedAt?: string;
    notes?: string;
}

// yyyy-mm-dd in the business's time zone (passed in: this file is also used in the browser, which has no such setting)
const dateIn = (timeZone: string) => new Date().toLocaleDateString("en-CA", { timeZone });

/** True when every check is passed or does not apply. */
export function allChecksDone(checks: Record<string, CheckResult>): boolean {
    return PROOF_CHECKS.every((c) => checks[c.key] === "ok" || checks[c.key] === "na");
}

/**
 * Cleans the proof settings from the product form. `setupChanged` is true when the printer or print file differs from what was saved.
 * Throws if someone tries to approve with checks still open.
 */
export function cleanProof(input: any, before: ProofDetails | undefined, setupChanged: boolean, timeZone = "UTC"): ProofDetails | undefined {
    if (!input || input.tracked !== true) return undefined;
    const checks: Record<string, CheckResult> = {};
    for (const c of PROOF_CHECKS) {
        const v = input.checks?.[c.key];
        checks[c.key] = v === "ok" || v === "na" ? v : "";
    }
    const today = () => dateIn(timeZone);
    let status: ProofStatus = (PROOF_STATUSES as readonly string[]).includes(input.status) ? input.status : "draft";
    const proof: ProofDetails = {
        tracked: true,
        status,
        checks,
        orderedAt: before?.orderedAt,
        approvedAt: before?.approvedAt,
        notes: String(input.notes ?? "").trim().slice(0, 4000),
    };
    // A new printer or file needs a new proof (unless it was never past the proof stage).
    if (setupChanged && (status === "approved" || status === "live") && (before?.status === "approved" || before?.status === "live")) {
        status = "proof_ordered";
        proof.status = status;
        proof.approvedAt = undefined;
        for (const c of PROOF_CHECKS) proof.checks[c.key] = "";
    }
    if ((status === "approved" || status === "live") && !allChecksDone(proof.checks)) {
        throw new Error("Mark every proof check OK or not applicable before approving the proof.");
    }
    if (status === "proof_ordered" && !proof.orderedAt) proof.orderedAt = today();
    if (status === "approved" && !proof.approvedAt) proof.approvedAt = today();
    if (status === "live" && !proof.approvedAt) proof.approvedAt = today();
    if (status === "draft") {
        proof.orderedAt = undefined;
        proof.approvedAt = undefined;
    }
    return proof;
}

/** Whether a physical product can be bought: products without proof tracking always can; tracked ones only when live. */
export function onSale(physical: { proof?: ProofDetails } | null | undefined): boolean {
    const proof = physical?.proof;
    return !proof?.tracked || proof.status === "live";
}
