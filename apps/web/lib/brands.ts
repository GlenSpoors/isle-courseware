import mongoose from "mongoose";
import DomainModel from "@models/Domain";
import CourseModel from "@models/Course";
import CommunityModel from "@models/Community";
import PaymentPlanModel from "@models/PaymentPlan";

/**
 * Every brand the site knows, also ones with no products yet (so a plan can include a brand before its first release):
 * products' brands (published or not), brands given a theme, and brands named in plans and memberships. Sorted, one
 * spelling each (the first met), whatever the case.
 */
export async function siteBrands(domain: mongoose.Types.ObjectId): Promise<string[]> {
    const site: any = await (DomainModel as any).findById(domain, { brandThemes: 1 }).lean();
    const allPlans: any[] = await (PaymentPlanModel as any).find({ domain, archived: false }, { brands: 1, includes: 1 }).lean();
    const communities: any[] = await (CommunityModel as any).find({ domain, deleted: { $ne: true } }, { includes: 1 }).lean();
    const named = [
        ...(await (CourseModel as any).distinct("brand", { domain })),
        ...Object.keys(site?.brandThemes ?? {}),
        ...allPlans.flatMap((p) => [...(p.brands ?? []), ...(p.includes?.brands ?? [])]),
        ...communities.flatMap((c: any) => c.includes?.brands ?? []),
    ];
    const seen = new Map<string, string>();
    for (const b of named) {
        const t = String(b ?? "").trim();
        if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
    }
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
}
