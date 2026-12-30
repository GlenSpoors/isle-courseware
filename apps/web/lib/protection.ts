import mongoose from "mongoose";
import ProtectionSettingModel from "@/models/ProtectionSetting";

export const DEFAULT_TICK_WORDING =
    "I accept the Terms of Use and have read the Privacy Policy.";

export interface Protection {
    askTerms: boolean;
    tickWording: string;
    recordAccess: boolean;
    keepMonths: number;
    markCopies: boolean;
}

/** The owner's choices (Records page). Every part is off until it is switched on there. */
export async function getProtection(
    domain: mongoose.Types.ObjectId,
): Promise<Protection> {
    const saved: any = await ProtectionSettingModel.findOne({ domain }).lean();
    return {
        askTerms: !!saved?.askTerms,
        tickWording: saved?.tickWording || DEFAULT_TICK_WORDING,
        recordAccess: !!saved?.recordAccess,
        keepMonths: saved?.keepMonths ?? 0,
        markCopies: !!saved?.markCopies,
    };
}
