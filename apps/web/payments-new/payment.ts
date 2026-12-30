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

export default interface Payment {
    setup: () => void;
    initiate: (obj: InitiateProps) => void;
    // Several things paid for at once. Providers without it have no cart.
    initiateCart?: (obj: CartProps) => Promise<string>;
    // When a provider signs its webhooks, this checks the signature on the raw body and returns the event.
    // It must throw if the signature is missing or wrong (the webhook route then refuses the request).
    verifyWebhook?: (rawBody: string, headers: Headers) => Promise<any>;
    verify: (event: any) => Promise<boolean>;
    getPaymentIdentifier: (event: any) => unknown;
    getMetadata: (event: any) => Record<string, unknown>;
    getName: () => string;
    cancel: (id: string) => void;
    getSubscriptionId: (event: any) => string;
    validateSubscription: (subscriptionId: string) => Promise<boolean>;
    getCurrencyISOCode: () => Promise<string>;
}
