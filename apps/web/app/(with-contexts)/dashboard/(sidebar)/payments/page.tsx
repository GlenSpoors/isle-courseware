"use client";

import { DATE_LOCALE, countryOf } from "@courselit/utils";
import { useCallback, useContext, useEffect, useState } from "react";
import { SiteInfoContext } from "@components/contexts";
import DashboardContent from "@components/admin/dashboard-content";
import { Button } from "@/components/ui/button";
import { useToast } from "@courselit/components-library";
import { UIConstants } from "@courselit/common-models";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import { TOAST_TITLE_ERROR } from "@ui-config/strings";

const { permissions } = UIConstants;

type Row = {
    invoiceId: string;
    number: string;
    date: string;
    amount: number;
    currency: string;
    gst: number;
    buyer: string;
    item: string;
    inCart?: boolean;
    processor: string;
    refunded: boolean;
    refundNumber: string;
    refundedTotal?: number;
    refundable?: number;
    partRefunds?: { number: string; amount: number; reason: string }[];
    canCancel: boolean;
    endsAt?: string | null;
    endsSoon?: boolean;
    payments: number;
};

/** Paid orders, with a Refund button (full refund through Stripe, a credit note is emailed and access ends). */
export default function PaymentsPage() {
    const siteinfo = useContext(SiteInfoContext);
    const fetch = useGraphQLFetch();
    const { toast } = useToast();
    const [rows, setRows] = useState<Row[]>([]);
    const [busy, setBusy] = useState("");
    // The row whose "cancel subscription" choices are open, and the choice made.
    const [cancelling, setCancelling] = useState("");
    const [choice, setChoice] = useState("last");
    // The row whose "part refund" form is open, the amount and the reason.
    const [partOpen, setPartOpen] = useState("");
    const [partAmount, setPartAmount] = useState("");
    const [partReason, setPartReason] = useState("");

    const part = async (row: Row) => {
        const amount = Number(partAmount);
        if (!(amount > 0) || amount > (row.refundable ?? row.amount)) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: `Give an amount between 0.01 and ${(row.refundable ?? row.amount).toFixed(2)}.`,
                variant: "destructive",
            });
            return;
        }
        if (
            !window.confirm(
                `Refund ${amount.toFixed(2)} of ${row.amount.toFixed(2)} to ${row.buyer}? They keep access. A credit note for ${amount.toFixed(2)} is emailed.`,
            )
        )
            return;
        setBusy(row.invoiceId);
        try {
            await fetch
                .setPayload({
                    query: `mutation ($id: String!, $a: Float!, $r: String) { r: refundPart(invoiceId: $id, amount: $a, reason: $r) }`,
                    variables: { id: row.invoiceId, a: amount, r: partReason },
                })
                .build()
                .exec();
            setPartOpen("");
            setPartAmount("");
            setPartReason("");
            await load();
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        } finally {
            setBusy("");
        }
    };

    const load = useCallback(async () => {
        try {
            const response = await fetch
                .setPayload({ query: `query { p: getPaymentsList }` })
                .build()
                .exec();
            setRows(response?.p?.invoices ?? []);
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => {
        void load();
    }, [load]);

    const refund = async (row: Row) => {
        if (
            !window.confirm(
                `Refund ${row.amount.toFixed(2)} to ${row.buyer}? Their access to "${row.item}" ends and a credit note is emailed.`,
            )
        )
            return;
        setBusy(row.invoiceId);
        try {
            await fetch
                .setPayload({
                    query: `mutation ($id: String!) { r: refundInvoice(invoiceId: $id) }`,
                    variables: { id: row.invoiceId },
                })
                .build()
                .exec();
            await load();
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        } finally {
            setBusy("");
        }
    };

    const cancel = async (row: Row) => {
        setBusy(row.invoiceId);
        try {
            await fetch
                .setPayload({
                    query: `mutation ($id: String!, $r: String!) { r: cancelSubscription(invoiceId: $id, refund: $r) }`,
                    variables: { id: row.invoiceId, r: choice },
                })
                .build()
                .exec();
            setCancelling("");
            await load();
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        } finally {
            setBusy("");
        }
    };

    return (
        <DashboardContent
            breadcrumbs={[{ label: "Payments", href: "#" }]}
            permissions={[permissions.manageSettings]}
        >
            <div className="space-y-4" data-testid="payments">
                <h1 className="text-4xl font-semibold">Payments</h1>
                <p className="text-muted-foreground">
                    Paid orders, newest first. A full refund goes back to the
                    buyer&apos;s card through Stripe, a credit note is emailed,
                    and their access ends; a part refund keeps their access and
                    gets its own credit note. Refunds made in Stripe&apos;s own
                    dashboard are recorded here too.
                </p>
                <div className="overflow-x-auto rounded-md border bg-white text-black">
                    <table className="w-full text-sm">
                        <thead className="bg-neutral-100 text-left">
                            <tr>
                                <th className="p-2">Date</th>
                                <th className="p-2">Invoice</th>
                                <th className="p-2">Buyer</th>
                                <th className="p-2">Item</th>
                                <th className="p-2 text-right">Amount</th>
                                <th className="p-2 text-right">
                                    {countryOf(siteinfo).tax?.name ?? "Tax"}
                                </th>
                                <th className="p-2"></th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.length === 0 && (
                                <tr>
                                    <td
                                        className="p-3 text-muted-foreground"
                                        colSpan={7}
                                    >
                                        No paid orders yet.
                                    </td>
                                </tr>
                            )}
                            {rows.map((row) => (
                                <tr key={row.invoiceId} className="border-t">
                                    <td className="p-2">
                                        {new Date(row.date).toLocaleDateString(
                                            DATE_LOCALE,
                                        )}
                                    </td>
                                    <td className="p-2">{row.number || "-"}</td>
                                    <td className="p-2">{row.buyer}</td>
                                    <td className="p-2">
                                        {row.item}
                                        {row.inCart ? (
                                            <span className="text-xs text-muted-foreground">
                                                {" "}
                                                (cart)
                                            </span>
                                        ) : null}
                                    </td>
                                    <td className="p-2 text-right">
                                        {row.currency.toUpperCase()}{" "}
                                        {row.amount.toFixed(2)}
                                    </td>
                                    <td className="p-2 text-right">
                                        {row.gst ? row.gst.toFixed(2) : "-"}
                                    </td>
                                    <td className="p-2">
                                        {row.refunded ? (
                                            <span className="text-muted-foreground">
                                                Refunded ({row.refundNumber})
                                            </span>
                                        ) : cancelling === row.invoiceId ? (
                                            <div
                                                className="space-y-1 text-left"
                                                data-testid="cancel-choices"
                                            >
                                                <p className="font-medium">
                                                    Cancel this subscription:
                                                </p>
                                                {[
                                                    [
                                                        "period_end",
                                                        "At the end of the period they have paid for (they keep access until then, no refund)",
                                                    ],
                                                    [
                                                        "last",
                                                        "Now, and refund this payment (access ends now)",
                                                    ],
                                                    [
                                                        "all",
                                                        `Now, and refund all ${row.payments} payment${row.payments === 1 ? "" : "s"} of this subscription (access ends now)`,
                                                    ],
                                                    [
                                                        "none",
                                                        "Now, no refund (access ends now)",
                                                    ],
                                                ].map(([value, label]) => (
                                                    <label
                                                        key={value}
                                                        className="flex items-center gap-2"
                                                    >
                                                        <input
                                                            type="radio"
                                                            name={`c-${row.invoiceId}`}
                                                            checked={
                                                                choice === value
                                                            }
                                                            onChange={() =>
                                                                setChoice(value)
                                                            }
                                                        />
                                                        {label}
                                                    </label>
                                                ))}
                                                <div className="flex gap-2 pt-1">
                                                    <Button
                                                        variant="destructive"
                                                        size="sm"
                                                        disabled={
                                                            busy ===
                                                            row.invoiceId
                                                        }
                                                        onClick={() =>
                                                            void cancel(row)
                                                        }
                                                    >
                                                        Cancel the subscription
                                                    </Button>
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        onClick={() =>
                                                            setCancelling("")
                                                        }
                                                    >
                                                        Back
                                                    </Button>
                                                </div>
                                            </div>
                                        ) : partOpen === row.invoiceId ? (
                                            <div
                                                className="space-y-1 text-left"
                                                data-testid="part-refund-form"
                                            >
                                                <p className="font-medium">
                                                    Refund part of this payment
                                                    (they keep access):
                                                </p>
                                                <label className="block">
                                                    Amount (up to{" "}
                                                    {(
                                                        row.refundable ??
                                                        row.amount
                                                    ).toFixed(2)}
                                                    )
                                                    <input
                                                        className="ml-2 w-28 rounded border p-1"
                                                        type="number"
                                                        step="0.01"
                                                        min="0.01"
                                                        max={
                                                            row.refundable ??
                                                            row.amount
                                                        }
                                                        value={partAmount}
                                                        onChange={(e) =>
                                                            setPartAmount(
                                                                e.target.value,
                                                            )
                                                        }
                                                    />
                                                </label>
                                                <label className="block">
                                                    Reason (shown on the credit
                                                    note, optional)
                                                    <input
                                                        className="mt-1 block w-full rounded border p-1"
                                                        maxLength={200}
                                                        value={partReason}
                                                        onChange={(e) =>
                                                            setPartReason(
                                                                e.target.value,
                                                            )
                                                        }
                                                    />
                                                </label>
                                                <div className="flex gap-2 pt-1">
                                                    <Button
                                                        variant="destructive"
                                                        size="sm"
                                                        disabled={
                                                            busy ===
                                                            row.invoiceId
                                                        }
                                                        onClick={() =>
                                                            void part(row)
                                                        }
                                                    >
                                                        Refund this amount
                                                    </Button>
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        onClick={() =>
                                                            setPartOpen("")
                                                        }
                                                    >
                                                        Back
                                                    </Button>
                                                </div>
                                            </div>
                                        ) : row.processor === "stripe" ? (
                                            <div className="flex gap-2">
                                                <Button
                                                    size="sm"
                                                    variant="destructive"
                                                    disabled={
                                                        busy === row.invoiceId
                                                    }
                                                    onClick={() =>
                                                        void refund(row)
                                                    }
                                                >
                                                    {row.refundedTotal
                                                        ? `Refund the rest (${(row.refundable ?? 0).toFixed(2)})`
                                                        : "Refund"}
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="destructive"
                                                    onClick={() => {
                                                        setPartAmount("");
                                                        setPartReason("");
                                                        setPartOpen(
                                                            row.invoiceId,
                                                        );
                                                    }}
                                                    data-testid="part-refund"
                                                >
                                                    Part refund…
                                                </Button>
                                                {!!row.refundedTotal && (
                                                    <span
                                                        className="self-center text-amber-700"
                                                        data-testid="part-refunded"
                                                    >
                                                        Part refunded{" "}
                                                        {row.refundedTotal.toFixed(
                                                            2,
                                                        )}{" "}
                                                        (
                                                        {(row.partRefunds ?? [])
                                                            .map(
                                                                (p) => p.number,
                                                            )
                                                            .join(", ")}
                                                        )
                                                    </span>
                                                )}
                                                {row.canCancel && (
                                                    <Button
                                                        size="sm"
                                                        variant="destructive"
                                                        onClick={() => {
                                                            setChoice(
                                                                "period_end",
                                                            );
                                                            setCancelling(
                                                                row.invoiceId,
                                                            );
                                                        }}
                                                    >
                                                        Cancel subscription…
                                                    </Button>
                                                )}
                                                {row.endsSoon && (
                                                    <span
                                                        className="self-center text-amber-700"
                                                        data-testid="ends-soon"
                                                    >
                                                        Ends{" "}
                                                        {row.endsAt
                                                            ? new Date(
                                                                  row.endsAt,
                                                              ).toLocaleDateString(
                                                                  DATE_LOCALE,
                                                              )
                                                            : "at the end of the period"}
                                                    </span>
                                                )}
                                            </div>
                                        ) : null}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </DashboardContent>
    );
}
