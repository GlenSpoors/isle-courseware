import { LoginProvider } from "./login-provider";
import { Media } from "./media";
import { PaymentMethod } from "./payment-method";

export default interface SiteInfo {
    title?: string;
    subtitle?: string;
    logo?: Partial<Media>;
    currencyISOCode?: string;
    paymentMethod?: PaymentMethod;
    stripeKey?: string;
    codeInjectionHead?: string;
    codeInjectionBody?: string;
    stripeSecret?: string;
    stripeWebhookSecret?: string;
    gradeBands?: { grade: string; min: number; label?: string }[];
    // Two-letter code of the country the business sells from (COUNTRIES in packages/utils); Australia when empty.
    country?: string;
    businessName?: string;
    businessAbn?: string;
    businessGst?: boolean;
    cartPostage?: string;
    businessAddress?: string;
    businessEmail?: string;
    paypalSecret?: string;
    paytmSecret?: string;
    mailingAddress?: string;
    hideCourseLitBranding?: boolean;
    // Height of the logo in the site header, in pixels.
    logoHeight?: number;
    razorpayKey?: string;
    razorpaySecret?: string;
    razorpayWebhookSecret?: string;
    lemonsqueezyKey?: string;
    lemonsqueezyStoreId?: string;
    lemonsqueezyOneTimeVariantId?: string;
    lemonsqueezySubscriptionMonthlyVariantId?: string;
    lemonsqueezySubscriptionYearlyVariantId?: string;
    lemonsqueezyWebhookSecret?: string;
    logins?: LoginProvider[];
    ssoTrustedDomain?: string;
}
