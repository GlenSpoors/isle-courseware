import { SiteInfo, Constants } from "@courselit/common-models";
import mongoose from "mongoose";
import { MediaSchema } from "./media";

export const SettingsSchema = new mongoose.Schema<SiteInfo>({
    title: { type: String },
    subtitle: { type: String },
    logo: MediaSchema,
    currencyISOCode: { type: String, maxlength: 3 },
    paymentMethod: { type: String, enum: Constants.paymentMethods },
    stripeKey: { type: String },
    codeInjectionHead: { type: String },
    codeInjectionBody: { type: String },
    stripeSecret: { type: String },
    // Grade bands for weighted totals: [{ grade: "HD", min: 85, label: "High Distinction" }, ...], highest first.
    gradeBands: { type: mongoose.Schema.Types.Mixed },
    // Who is selling, shown on tax invoices and receipts (the ABN and whether GST is charged).
    country: { type: String },
    businessName: { type: String },
    businessAbn: { type: String },
    businessGst: { type: Boolean },
    businessAddress: { type: String },
    businessEmail: { type: String },
    // Postage when a cart holds several posted items: "highest" (one parcel) or "sum".
    cartPostage: { type: String },
    // Stripe's signing secret for webhooks (whsec_…): payment messages without a valid signature are refused.
    stripeWebhookSecret: { type: String },
    paytmSecret: { type: String },
    paypalSecret: { type: String },
    mailingAddress: { type: String },
    hideCourseLitBranding: { type: Boolean, default: false },
    logoHeight: { type: Number },
    razorpayKey: { type: String },
    razorpaySecret: { type: String },
    razorpayWebhookSecret: { type: String },
    lemonsqueezyKey: { type: String },
    lemonsqueezyStoreId: { type: String },
    lemonsqueezyWebhookSecret: { type: String },
    lemonsqueezyOneTimeVariantId: { type: String },
    lemonsqueezySubscriptionMonthlyVariantId: { type: String },
    lemonsqueezySubscriptionYearlyVariantId: { type: String },
    logins: { type: [String], enum: Object.values(Constants.LoginProvider) },
    ssoTrustedDomain: { type: String },
});
