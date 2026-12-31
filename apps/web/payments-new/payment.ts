import { MembershipEntityType, PaymentPlan } from "@courselit/common-models";

export interface InitiateProps {
    metadata: Metadata;
    paymentPlan: PaymentPlan;
    product: {
        id: string;
        title: string;
        type: MembershipEntityType;
    };
    origin: string;
    // A physical item: collect a delivery address and charge postage.
    // Physical items bought in several combinations or quantities.
    lines?: { detail: string; unitPrice: number; quantity: number }[];
    physical?: { shipAu: number; shipWorld: number | null; makingTime?: string };
}

export interface CartProps {
    cartId: string;
    currencyISOCode: string;
    origin: string;
    lines: { name: string; unitPrice: number; quantity: number }[];
    postage?: { au: number; world: number | null };
}

interface Metadata {
    membershipId: string;
    invoiceId: string;
}

/** The parts of a provider's message that the webhook route reads. Only Stripe sends most of them. */
export interface PaymentNotice {
    type?: string;
    data?: {
        object?: {
            id?: string;
            amount?: number;
            amount_refunded?: number;
            amount_paid?: number;
            billing_reason?: string | null;
            currency?: string;
            customer?: unknown;
            invoice?: string | null;
            metadata?: Record<string, string> | null;
            payment_intent?: string | null;
            subscription?: string | null;
        };
    };
}

export default interface Payment {
    name: string;
    setup: () => void;
    initiate: (obj: InitiateProps) => void;
    // Several things paid for at once. Providers without it have no cart.
    initiateCart?: (obj: CartProps) => Promise<string>;
    // When a provider signs its webhooks, this checks the signature on the raw body and returns the event.
    // It must throw if the signature is missing or wrong (the webhook route then refuses the request).
    verifyWebhook?: (rawBody: string, headers: Headers) => Promise<PaymentNotice>;
    // `event` is the provider's own message: each provider's class says what its own look like.
    verify: (event: any) => Promise<boolean>;
    getPaymentIdentifier: (event: any) => string;
    getMetadata: (event: any) => Record<string, string>;
    getName: () => string;
    cancel: (id: string) => void;
    getSubscriptionId: (event: any) => string | undefined;
    validateSubscription: (subscriptionId: string) => Promise<boolean>;
    getCurrencyISOCode: () => Promise<string>;
}
