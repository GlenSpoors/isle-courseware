import { Constants, Invoice } from "@courselit/common-models";
import { generateUniqueId } from "@courselit/utils";
import mongoose, { Model } from "mongoose";

/** One combination of a physical item that was bought: "XL, red", twice, at this price each. */
export interface InvoiceItem {
    answers: string[];
    chosen: { label: string; value: string }[];
    quantity: number;
    unitPrice: number;
}

export interface InternalInvoice extends Invoice {
    domain: mongoose.Types.ObjectId;
    number?: string;
    gstAmount?: number;
    paymentIntentId?: string;
    stripeInvoiceId?: string;
    refundedAt?: Date;
    refundNumber?: string;
    refundAmount?: number;
    // Part refunds so far (the whole refund is refundedAt/refundNumber above).
    refundedTotal?: number;
    partRefunds?: { refundId: string; amount: number; number: string; reason?: string; at: Date }[];
    shippingAmount?: number;
    // What the buyer chose at checkout (dedication, signed, size…), copied onto the order when it is paid.
    customOptions?: { label: string; value: string }[];
    items?: InvoiceItem[];
    planChange?: boolean;
    // Bought together in one cart payment; listAmount is the price before any discount or postage.
    cartId?: string;
    listAmount?: number;
    // Extra postage paid later for a parcel (lib/parcels.ts): refunding it never ends access.
    postageOnly?: boolean;
    // Who paid and for what, written when the account or the thing bought is deleted (lib/forget-person.ts).
    buyer?: { name: string; email: string };
    itemName?: string;
}

const InvoiceSchema = new mongoose.Schema<InternalInvoice>(
    {
        domain: { type: mongoose.Schema.Types.ObjectId, required: true },
        invoiceId: {
            type: String,
            required: true,
            unique: true,
            default: generateUniqueId,
        },
        membershipId: { type: String, required: true },
        membershipSessionId: { type: String, required: true },
        amount: { type: Number, required: true },
        status: {
            type: String,
            enum: Object.values(Constants.InvoiceStatus),
            default: Constants.InvoiceStatus.PENDING,
        },
        paymentProcessor: { type: String, required: true },
        paymentProcessorEntityId: { type: String },
        paymentProcessorTransactionId: { type: String },
        currencyISOCode: { type: String, required: true },
        // Sequential tax invoice number (e.g. 000123) and the GST included in the amount, set once when it is paid.
        number: { type: String },
        gstAmount: { type: Number },
        // Stripe's payment id, so a refund (made here or in Stripe's dashboard) can be matched to this invoice.
        paymentIntentId: { type: String, index: true, sparse: true },
        // A subscription's payments sit on a Stripe invoice (in_…), not directly on a checkout session.
        stripeInvoiceId: { type: String, index: true, sparse: true },
        // Set once when the whole amount is refunded; the credit note number and amount go with it.
        refundedAt: { type: Date },
        refundNumber: { type: String },
        refundAmount: { type: Number },
        customOptions: { type: [mongoose.Schema.Types.Mixed], default: undefined },
        // A physical purchase: [{ answers, chosen, quantity, unitPrice }].
        items: { type: [mongoose.Schema.Types.Mixed], default: undefined },
        // The charge made when a subscriber is moved between plans: refunding it does not end their access.
        planChange: { type: Boolean },
        cartId: { type: String, index: true, sparse: true },
        listAmount: { type: Number },
        refundedTotal: { type: Number },
        partRefunds: { type: [mongoose.Schema.Types.Mixed], default: undefined },
        // Postage included in the amount (physical items).
        shippingAmount: { type: Number },
        postageOnly: { type: Boolean },
        buyer: { type: mongoose.Schema.Types.Mixed },
        itemName: { type: String },
    },
    {
        timestamps: true,
    },
);

const InvoiceModel =
    (mongoose.models.Invoice as Model<InternalInvoice> | undefined) ||
    mongoose.model<InternalInvoice>("Invoice", InvoiceSchema);

export default InvoiceModel;
