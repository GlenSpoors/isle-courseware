import { NextRequest } from "next/server";
import { getDomain, getUser } from "../initiate/route";
import { auth } from "@/auth";
import { error } from "@/services/logger";
import InvoiceModel from "@models/Invoice";
import Membership from "@models/Membership";

interface RequestPayload {
    id: string;
}

export async function POST(req: NextRequest) {
    const body: RequestPayload = await req.json();
    const domainName = req.headers.get("domain");

    try {
        const domain = await getDomain(domainName);
        if (!domain) {
            return Response.json(
                { message: "Domain not found" },
                { status: 404 },
            );
        }

        const session = await auth.api.getSession({
            headers: req.headers,
        });
        const user = await getUser(session, domain._id);

        if (!user) {
            return Response.json({}, { status: 401 });
        }

        const { id } = body;

        if (!id) {
            return Response.json({ message: "Bad request" }, { status: 400 });
        }

        // One invoice, or all those of a cart.
        const invoices: any[] = await (InvoiceModel as any).find({
            domain: domain._id,
            $or: [{ invoiceId: String(id) }, { cartId: String(id) }],
        });
        const invoice =
            invoices.find((i) => i.status !== "paid") ?? invoices[0];

        if (!invoice) {
            return Response.json(
                { message: "Item not found" },
                { status: 404 },
            );
        }

        const membership = await Membership.findOne({
            membershipId: invoice.membershipId,
        });

        if (!membership || membership.userId !== user.userId) {
            return Response.json({}, { status: 401 });
        }

        return Response.json({ status: invoice.status });
    } catch (err: any) {
        error(`Error verifying invoice: ${err.message}`, {
            domain: domainName,
            body,
            stack: err.stack,
        });
        return Response.json({ message: err.message }, { status: 500 });
    }
}
