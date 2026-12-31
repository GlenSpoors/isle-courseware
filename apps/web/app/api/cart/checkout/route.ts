import type { InternalMembership } from "@courselit/orm-models";
import { NextRequest } from "next/server";
import { Constants } from "@courselit/common-models";
import { generateUniqueId } from "@courselit/utils";
import { auth } from "@/auth";
import InvoiceModel from "@models/Invoice";
import { getMembership } from "@/graphql/users/logic";
import { getPaymentMethodFromSettings } from "@/payments-new";
import { priceCart, type CartProduct } from "@/lib/cart";
import { linesAsAnswers } from "@/lib/product-variants";
import { responses } from "@config/strings";
import { acceptAtCheckout } from "@/lib/terms";
import { error } from "@/services/logger";
import { getDomain, getUser } from "../../payment/initiate/route";

const refuse = (message: string, status: number) =>
    Response.json({ status: "failed", error: message }, { status });

/**
 * Pays for the whole cart at once: one Stripe checkout with a line for each thing, one postage charge. Each product gets
 * its own invoice record (so it can be refunded on its own); they share a cart id and one tax invoice number.
 */
export async function POST(req: NextRequest) {
    const domainName = req.headers.get("domain");
    try {
        const domain = await getDomain(domainName);
        if (!domain) return refuse("Domain not found", 404);
        const session = await auth.api.getSession({ headers: req.headers });
        const user = await getUser(session, domain._id);
        if (!user) return refuse("Sign in to check out.", 401);

        const body = await req.json();
        const cart = await priceCart(domain._id, body?.items, user.userId);
        if (!cart.ok) {
            return refuse(
                cart.lines.find((l) => l.problem)?.problem ??
                    "Your cart is empty.",
                409,
            );
        }
        if (!(cart.subtotal > 0)) return refuse("There is nothing to pay.", 400);

        const method = await getPaymentMethodFromSettings(domain.settings);
        if (!method) return refuse(responses.payment_invalid_settings, 500);
        if (!("initiateCart" in method))
            return refuse(
                "The cart works with Stripe payments only. Buy items one at a time.",
                400,
            );

        const refusal = await acceptAtCheckout({
            domain: domain._id,
            user,
            accepted: body?.acceptTerms,
            item: cart.products.map((p) => p.title).join(", "),
            headers: req.headers,
        });
        if (refusal) return refuse(refusal, 409);

        const cartId = generateUniqueId();
        const currencyISOCode = await method.getCurrencyISOCode();
        const waiting: { membership: InternalMembership; product: CartProduct; invoiceId: string }[] =
            [];
        for (const product of cart.products) {
            const membership = await getMembership({
                domainId: domain._id,
                userId: user.userId,
                entityType: Constants.MembershipEntityType.COURSE,
                entityId: product.productId,
                planId: product.planId,
            });
            waiting.push({ membership, product, invoiceId: generateUniqueId() });
        }

        const origin = String(body?.origin ?? "");
        const sessionId = await method.initiateCart({
            cartId,
            currencyISOCode,
            origin,
            lines: cart.products.flatMap((product) =>
                product.lines.map((line) => ({
                    name: line.chosen.length
                        ? `${product.title} (${line.chosen.map((c) => c.value).join(", ").slice(0, 120)})`
                        : product.title,
                    unitPrice: product.physical
                        ? line.unitPrice
                        : product.amount,
                    quantity: line.quantity,
                })),
            ),
            postage:
                cart.postageAu === null
                    ? undefined
                    : { au: cart.postageAu, world: cart.postageWorld },
        });

        for (const { membership, product, invoiceId } of waiting) {
            // A physical item bought before keeps its record as it is.
            const again =
                !!product.physical &&
                membership.status === Constants.MembershipStatus.ACTIVE;
            if (!again) {
                membership.paymentPlanId = product.planId;
                membership.status = Constants.MembershipStatus.PENDING;
                membership.sessionId = generateUniqueId();
                membership.subscriptionId = undefined;
                membership.subscriptionMethod = undefined;
                await membership.save();
            }
            const customOptions = linesAsAnswers(
                product.physical ? product.lines : [],
            );
            await InvoiceModel.create({
                domain: domain._id,
                invoiceId,
                cartId,
                listAmount: product.amount,
                membershipId: membership.membershipId,
                membershipSessionId: membership.sessionId,
                amount: product.amount,
                status: Constants.InvoiceStatus.PENDING,
                paymentProcessor: method.name,
                paymentProcessorEntityId: sessionId,
                currencyISOCode,
                ...(product.physical ? { items: product.lines } : {}),
                ...(customOptions.length ? { customOptions } : {}),
            });
        }

        return Response.json({
            status: "initiated",
            paymentTracker: sessionId,
            cartId,
        });
    } catch (err: any) {
        error(`Error checking out a cart: ${err.message}`, {
            domain: domainName,
            stack: err.stack,
        });
        return refuse(err.message, 500);
    }
}
