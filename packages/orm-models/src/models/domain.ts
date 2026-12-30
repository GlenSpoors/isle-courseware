import mongoose from "mongoose";
import { SettingsSchema } from "./site-info";
import { TypefaceSchema } from "./typeface";
import {
    Constants,
    Features,
    Domain as PublicDomain,
    Typeface,
} from "@courselit/common-models";

export interface Domain extends PublicDomain {
    _id: mongoose.Types.ObjectId;
    lastEditedThemeId?: string;
    // Which theme each brand uses: { "Brand name": themeId }. A product's own theme wins over this.
    brandThemes?: Record<string, string>;
    invoiceCounter?: number;
    creditNoteCounter?: number;
    features?: Features[];
}

export const defaultTypeface: Typeface = {
    section: "default",
    typeface: "Roboto",
    fontWeights: [300, 400, 500, 700],
    fontSize: 0,
    lineHeight: 0,
    letterSpacing: 0,
    case: "captilize",
};

export const DomainSchema = new mongoose.Schema<Domain>(
    {
        name: { type: String, required: true, unique: true },
        customDomain: { type: String, unique: true, sparse: true },
        email: { type: String, required: true },
        deleted: { type: Boolean, required: true, default: false },
        settings: SettingsSchema,
        // Last tax invoice number handed out (numbers run 1, 2, 3 with no gaps).
        invoiceCounter: { type: Number, default: 0 },
        creditNoteCounter: { type: Number, default: 0 },
        themeId: { type: String },
        lastEditedThemeId: { type: String },
        brandThemes: { type: mongoose.Schema.Types.Mixed, default: {} },
        sharedWidgets: {
            type: mongoose.Schema.Types.Mixed,
            default: {},
        },
        draftSharedWidgets: {
            type: mongoose.Schema.Types.Mixed,
            default: {},
        },
        typefaces: {
            type: [TypefaceSchema],
            default: [defaultTypeface],
        },
        draftTypefaces: {
            type: [TypefaceSchema],
            default: [defaultTypeface],
        },
        firstRun: { type: Boolean, required: true, default: false },
        tags: { type: [String], default: [] },
        checkSubscriptionStatusAfter: { type: Date },
        quota: new mongoose.Schema<Domain["quota"]>({
            mail: new mongoose.Schema<Domain["quota"]["mail"]>({
                daily: { type: Number, default: 0 },
                monthly: { type: Number, default: 0 },
                dailyCount: { type: Number, default: 0 },
                monthlyCount: { type: Number, default: 0 },
                lastDailyCountUpdate: { type: Date, default: Date.now },
                lastMonthlyCountUpdate: { type: Date, default: Date.now },
            }),
        }),
        features: {
            type: [String],
            enum: Object.values(Constants.Features),
            default: [],
        },
    },
    {
        timestamps: true,
    },
);
