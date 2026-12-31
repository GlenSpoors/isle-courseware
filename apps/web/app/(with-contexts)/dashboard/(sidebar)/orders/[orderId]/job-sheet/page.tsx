"use client";

import { use, useContext, useEffect, useState } from "react";
import DashboardContent from "@components/admin/dashboard-content";
import { AddressContext } from "@components/contexts";
import { DATE_LOCALE, FetchBuilder } from "@courselit/utils";
import { UIConstants } from "@courselit/common-models";

const { permissions } = UIConstants;

type Sheet = {
    orderId: string;
    orderDate: string;
    invoiceNumber: string;
    item: string;
    quantity: number;
    spec: string;
    printFile: string;
    makingTime: string;
    customOptions: { label: string; value: string }[];
    partner: { name: string; contactName: string; email: string; phone: string; website: string; postsOrders: boolean; turnaroundDays: number | null } | null;
    printStatus: string;
    deliverTo: Record<string, string> | null;
    returnToUs: boolean;
    notes: string;
};

/**
 * The job sheet for one order: what the printer is to make, from which file, in what spec, and where it goes (the buyer's address only
 * when the printer posts it for us; otherwise it comes back to us to pack and post). Print it, or open an email to the printer.
 */
export default function JobSheetPage(props: { params: Promise<{ orderId: string }> }) {
    const { orderId } = use(props.params);
    const address = useContext(AddressContext);
    const [sheet, setSheet] = useState<Sheet | null>(null);
    const [error, setError] = useState("");

    useEffect(() => {
        new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload({ query: `query ($o: String!) { j: getJobSheet(orderId: $o) }`, variables: { o: orderId } })
            .setIsGraphQLEndpoint(true)
            .build()
            .exec()
            .then((r: any) => setSheet(r.j))
            .catch((e: any) => setError(e.message));
    }, [address.backend, orderId]);

    const lines = (s: Sheet) => [
        `Print job: ${s.item}`,
        `Order ${s.orderId.slice(0, 8)}${s.invoiceNumber ? ` (invoice ${s.invoiceNumber})` : ""}, ${new Date(s.orderDate).toLocaleDateString(DATE_LOCALE)}`,
        `Quantity: ${s.quantity}`,
        s.spec ? `Details: ${s.spec}` : "",
        s.printFile ? `Print file: ${s.printFile}` : "",
        s.deliverTo
            ? `Post to: ${[s.deliverTo.name, s.deliverTo.line1, s.deliverTo.line2, [s.deliverTo.city, s.deliverTo.state, s.deliverTo.postal_code].filter(Boolean).join(" "), s.deliverTo.country].filter(Boolean).join(", ")}`
            : "Deliver back to us (we pack and post it).",
    ].filter(Boolean);

    return (
        <DashboardContent breadcrumbs={[{ label: "Orders", href: "/dashboard/orders" }, { label: "Job sheet", href: "#" }]} permissions={[permissions.manageSettings]}>
            <div className="mx-auto max-w-3xl space-y-4 bg-white p-6 text-black print:p-0" data-testid="job-sheet">
                {error && <p role="alert" className="text-red-700">{error}</p>}
                {!sheet && !error && <p>Loading…</p>}
                {sheet && (
                    <>
                        <div className="flex flex-wrap items-start justify-between gap-2 print:hidden">
                            <p className="text-sm text-neutral-600">Check it, then print it or email it to the printer.</p>
                            <span className="flex gap-2">
                                {sheet.partner?.email && (
                                    <a className="rounded-md border border-black bg-white px-3 py-1.5 text-sm hover:bg-neutral-200" href={`mailto:${sheet.partner.email}?subject=${encodeURIComponent("Print job: " + sheet.item)}&body=${encodeURIComponent(lines(sheet).join("\n"))}`} data-testid="email-partner">
                                        Email the printer
                                    </a>
                                )}
                                <button type="button" className="rounded-md border border-black bg-white px-3 py-1.5 text-sm hover:bg-neutral-200" onClick={() => window.print()}>
                                    Print / save as PDF
                                </button>
                            </span>
                        </div>
                        <h1 className="text-3xl font-semibold">Print job sheet</h1>
                        <table className="w-full border-collapse text-sm">
                            <tbody>
                                <tr className="border-b"><th className="w-40 p-2 text-left">Item</th><td className="p-2">{sheet.item}</td></tr>
                                <tr className="border-b"><th className="p-2 text-left">Quantity</th><td className="p-2">{sheet.quantity}</td></tr>
                                <tr className="border-b"><th className="p-2 text-left">Order</th><td className="p-2">{sheet.orderId.slice(0, 8)} · {new Date(sheet.orderDate).toLocaleDateString(DATE_LOCALE)}{sheet.invoiceNumber ? ` · invoice ${sheet.invoiceNumber}` : ""}</td></tr>
                                <tr className="border-b"><th className="p-2 text-left">Print file</th><td className="p-2 break-all">{sheet.printFile || "Not set on the product"}</td></tr>
                                <tr className="border-b"><th className="p-2 text-left">Size, paper, finish</th><td className="p-2 whitespace-pre-wrap">{sheet.spec || "Not set on the product"}</td></tr>
                                {sheet.customOptions.map((o, i) => (
                                    <tr key={i} className="border-b"><th className="p-2 text-left">{o.label}</th><td className="p-2">{o.value}</td></tr>
                                ))}
                                <tr className="border-b"><th className="p-2 text-left">Printer</th><td className="p-2">{sheet.partner ? `${sheet.partner.name}${sheet.partner.contactName ? ` (${sheet.partner.contactName})` : ""}${sheet.partner.phone ? ` · ${sheet.partner.phone}` : ""}${sheet.partner.email ? ` · ${sheet.partner.email}` : ""}` : "No printer chosen on the product"}</td></tr>
                                <tr className="border-b"><th className="p-2 text-left">Making time</th><td className="p-2">{sheet.makingTime || (sheet.partner?.turnaroundDays ? `${sheet.partner.turnaroundDays} days` : "–")}</td></tr>
                                <tr className="border-b">
                                    <th className="p-2 text-left">Send to</th>
                                    <td className="p-2" data-testid="deliver-to">
                                        {sheet.deliverTo ? (
                                            <>
                                                The printer posts it to the buyer:
                                                <br />
                                                {[sheet.deliverTo.name, sheet.deliverTo.line1, sheet.deliverTo.line2, [sheet.deliverTo.city, sheet.deliverTo.state, sheet.deliverTo.postal_code].filter(Boolean).join(" "), sheet.deliverTo.country].filter(Boolean).map((l, i) => (<span key={i}>{l}<br /></span>))}
                                            </>
                                        ) : (
                                            "Back to us. We pack and post it ourselves (the buyer's address is not on this sheet)."
                                        )}
                                    </td>
                                </tr>
                                {sheet.notes && <tr className="border-b"><th className="p-2 text-left">Notes</th><td className="p-2 whitespace-pre-wrap">{sheet.notes}</td></tr>}
                            </tbody>
                        </table>
                    </>
                )}
            </div>
        </DashboardContent>
    );
}
