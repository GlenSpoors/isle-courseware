/**
 * Grade bands turn a weighted total (a percentage) into a grade. The defaults are the usual Australian ones; the owner can
 * change them (Marks page, "Grade bands"). Bands are checked from the highest minimum down.
 */
export interface GradeBand {
    grade: string;
    min: number;
    label?: string;
}

export const DEFAULT_GRADE_BANDS: GradeBand[] = [
    { grade: "HD", min: 85, label: "High Distinction" },
    { grade: "D", min: 75, label: "Distinction" },
    { grade: "C", min: 65, label: "Credit" },
    { grade: "P", min: 50, label: "Pass" },
    { grade: "F", min: 0, label: "Fail" },
];

/** Cleans bands from the edit box: a grade of up to 6 letters, a minimum 0 to 100, highest first; at least one with minimum 0. */
export function cleanGradeBands(input: unknown): GradeBand[] {
    const list = Array.isArray(input) ? input : [];
    const bands = list
        .map((band: any) => ({
            grade: String(band?.grade ?? "").trim().slice(0, 6),
            min: Number(band?.min),
            label: String(band?.label ?? "").trim().slice(0, 40),
        }))
        .filter((band) => band.grade && Number.isFinite(band.min) && band.min >= 0 && band.min <= 100)
        .sort((a, b) => b.min - a.min);
    if (!bands.length || bands[bands.length - 1].min > 0) {
        throw new Error("The lowest grade band must start at 0%");
    }
    return bands;
}

/** The grade for a percentage (null when there is no total yet). */
export function gradeFor(percent: number | null, bands: GradeBand[] = DEFAULT_GRADE_BANDS): GradeBand | null {
    if (percent === null || !Number.isFinite(percent)) return null;
    const sorted = [...bands].sort((a, b) => b.min - a.min);
    return sorted.find((band) => percent >= band.min) ?? sorted[sorted.length - 1] ?? null;
}
