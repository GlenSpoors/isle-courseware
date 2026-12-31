"use client";

import {
    DATE_LOCALE,
    countryOf,
    formatMoney,
    roundMoney,
} from "@courselit/utils";
import { useCallback, useContext, useEffect, useState } from "react";
import { SiteInfoContext } from "@components/contexts";
import { parcelMessage, postageDifference, PAY_LINK, MAX_PARCELS } from "@/lib/parcels-core";
import DashboardContent from "@components/admin/dashboard-content";
import { Button } from "@/components/ui/button";
import { useToast } from "@courselit/components-library";
import { UIConstants } from "@courselit/common-models";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import { TOAST_TITLE_ERROR } from "@ui-config/strings";

const { permissions } = UIConstants;

type Order = {
    orderId: string;
    date: string;
    status: string;
    item: string;
    buyer: string;
    shipTo: Record<string, string>;
    shippingPaid: number;
    checkShipping: boolean;
    invoiceNumber: string;
    amount: number;
    carrier: string;
    trackingNumber: string;
    notes: string;
    sentAt: string | null;
    partnerName?: string;
    customOptions?: { label: string; value: string }[];
    printStatus?: string;
    together?: string[];
    buyerName?: string;
    userId?: string;
    parcelId?: string;
    addressKey?: string;
};

type Parcel = {
    parcelId: string;
    orderIds: string[];
    parcels: number;
    postage: number;
    paid: number;
    action: string;
    extra: { amount: number; status: string; paidAt: string | null } | null;
    refunded: number;
    subject: string;
    emailedAt: string | null;
};

/** Writes an amount in the site's own currency. */
const useMoney = () => {
    const { currencyISOCode } = useContext(SiteInfoContext);
    return (n: number) => formatMoney(n, currencyISOCode || "aud");
};
const isOpen = (o: Order) => o.status === "to-pack" || o.status === "packed";

const PRINT_LABELS: Record<string, string> = {
    "": "Not sent to the printer",
    sent: "Sent to the printer",
    printed: "Printed",
    posted: "Posted by the printer",
};

const LABELS: Record<string, string> = {
    "to-pack": "To pack",
    packed: "Packed",
    sent: "Sent",
    cancelled: "Cancelled",
};

/** Orders for physical items: the delivery address, and moving each one along (the buyer is emailed when it is sent). */
export default function OrdersPage() {
    const money = useMoney();
    const home = countryOf(useContext(SiteInfoContext));
    const fetch = useGraphQLFetch();
    const { toast } = useToast();
    const [orders, setOrders] = useState<Order[]>([]);
    const [edits, setEdits] = useState<
        Record<string, { carrier: string; trackingNumber: string }>
    >({});
    const [busy, setBusy] = useState("");
    const [show, setShow] = useState("open");
    const [postage, setPostage] = useState("highest");
    const [parcels, setParcels] = useState<Parcel[]>([]);
    // The order whose "Parcels and postage" panel is open, and the orders first ticked in it.
    const [planning, setPlanning] = useState<{ orderId: string; ids: string[] } | null>(null);

    const load = useCallback(async () => {
        try {
            const r = await fetch
                .setPayload({ query: `query { o: getOrders }` })
                .build()
                .exec();
            setOrders(r?.o?.orders ?? []);
            setPostage(r?.o?.cartPostage ?? "highest");
            setParcels(r?.o?.parcels ?? []);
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

    const changePostage = async (mode: string) => {
        try {
            await fetch
                .setPayload({
                    query: `mutation ($m: String!) { r: setCartPostage(mode: $m) }`,
                    variables: { m: mode },
                })
                .build()
                .exec();
            setPostage(mode);
            toast({ title: "Saved" });
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        }
    };

    const setPrint = async (o: Order, status: string) => {
        setBusy(o.orderId);
        try {
            await fetch
                .setPayload({
                    query: `mutation ($id: String!, $s: String!) { r: setPrintStatus(orderId: $id, status: $s) }`,
                    variables: { id: o.orderId, s: status },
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

    const move = async (o: Order, status: string) => {
        const e = edits[o.orderId] ?? {
            carrier: o.carrier,
            trackingNumber: o.trackingNumber,
        };
        setBusy(o.orderId);
        try {
            await fetch
                .setPayload({
                    query: `mutation ($id: String!, $s: String!, $c: String, $t: String, $n: String) { r: updateOrder(orderId: $id, status: $s, carrier: $c, trackingNumber: $t, notes: $n) }`,
                    variables: {
                        id: o.orderId,
                        s: status,
                        c: e.carrier,
                        t: e.trackingNumber,
                        n: o.notes,
                    },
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

    const parcelAction = async (query: string, parcelId: string, done: string) => {
        setBusy(parcelId);
        try {
            await fetch.setPayload({ query, variables: { id: parcelId } }).build().exec();
            toast({ title: done });
            await load();
        } catch (err: any) {
            toast({ title: TOAST_TITLE_ERROR, description: err.message, variant: "destructive" });
        } finally {
            setBusy("");
        }
    };
    // Other open orders by the same buyer to the same address (they can be posted together).
    const sameAddress = (o: Order) =>
        orders.filter((x) => x.orderId !== o.orderId && isOpen(x) && x.userId === o.userId && !!o.addressKey && x.addressKey === o.addressKey);

    const shown = orders.filter((o) =>
        show === "open"
            ? o.status === "to-pack" || o.status === "packed"
            : true,
    );

    return (
        <DashboardContent
            breadcrumbs={[{ label: "Orders", href: "#" }]}
            permissions={[permissions.manageSettings]}
        >
            <div className="space-y-4" data-testid="orders">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h1 className="text-4xl font-semibold">Orders</h1>
                    <div className="flex gap-2">
                        {["open", "all"].map((v) => (
                            <button
                                key={v}
                                type="button"
                                aria-pressed={show === v}
                                className={`rounded-md border border-black px-2.5 py-1 text-sm ${show === v ? "bg-black text-white" : "bg-white text-black"}`}
                                onClick={() => setShow(v)}
                            >
                                {v === "open" ? "To do" : "All"}
                            </button>
                        ))}
                    </div>
                </div>
                <p className="text-muted-foreground">
                    Orders for physical items. Mark an order packed, then sent:
                    the buyer is emailed (with the tracking number if you add
                    one).
                </p>
                <label className="flex flex-wrap items-center gap-2 text-sm">
                    Postage when a cart holds several posted items:
                    <select
                        aria-label="Cart postage"
                        className="rounded border border-black bg-white p-1 text-black"
                        value={postage}
                        onChange={(e) => void changePostage(e.target.value)}
                    >
                        <option value="highest">
                            Charge the dearest one only (one parcel)
                        </option>
                        <option value="sum">Add them all up</option>
                    </select>
                </label>
                <p className="text-sm text-muted-foreground">
                    Too big for one parcel, or several orders going to the same
                    address? Open <strong>Parcels and postage</strong> on an
                    order: post orders together and refund the postage saved, or
                    split an order into several parcels and email the buyer a
                    link to pay the extra.
                </p>
                {shown.length === 0 && <p>No orders here.</p>}
                {shown.map((o) => {
                    const a = o.shipTo || {};
                    const e = edits[o.orderId] ?? {
                        carrier: o.carrier,
                        trackingNumber: o.trackingNumber,
                    };
                    return (
                        <div
                            key={o.orderId}
                            className="rounded-md border bg-white p-3 text-black"
                            data-testid="order"
                        >
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <strong>{o.item}</strong>
                                <span className="text-sm">
                                    {LABELS[o.status] ?? o.status} ·{" "}
                                    {new Date(o.date).toLocaleDateString(
                                        DATE_LOCALE,
                                    )}{" "}
                                    · invoice {o.invoiceNumber || "-"} ·{" "}
                                    {money(o.amount)} (postage {money(o.shippingPaid)})
                                </span>
                            </div>
                            <p className="mt-1 text-sm">
                                {a.name}
                                <br />
                                {a.line1}
                                {a.line2 ? `, ${a.line2}` : ""}
                                <br />
                                {a.city} {a.state} {a.postalCode} {a.country}
                                <span className="text-neutral-500">
                                    {" "}
                                    · {o.buyer}
                                </span>
                            </p>
                            {!!o.together?.length && (
                                <p
                                    className="mt-1 text-sm"
                                    data-testid="order-together"
                                >
                                    Bought in the same cart as:{" "}
                                    {o.together.join(", ")}
                                </p>
                            )}
                            {!!o.customOptions?.length && (
                                <p
                                    className="mt-1 text-sm"
                                    data-testid="order-options"
                                >
                                    <strong>Buyer chose:</strong>{" "}
                                    {o.customOptions
                                        .map((x) => `${x.label}: ${x.value}`)
                                        .join(" · ")}
                                </p>
                            )}
                            {o.partnerName && o.status !== "cancelled" && (
                                <div
                                    className="mt-2 flex flex-wrap items-center gap-2 rounded border border-dashed p-2 text-sm"
                                    data-testid="order-printing"
                                >
                                    <span>
                                        Printer:{" "}
                                        <strong>{o.partnerName}</strong> ·{" "}
                                        <span data-testid="print-status">
                                            {PRINT_LABELS[
                                                o.printStatus ?? ""
                                            ] ?? o.printStatus}
                                        </span>
                                    </span>
                                    <a
                                        className="underline"
                                        href={`/dashboard/orders/${o.orderId}/job-sheet`}
                                        data-testid="job-sheet-link"
                                    >
                                        Job sheet
                                    </a>
                                    {o.printStatus !== "sent" && (
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            disabled={busy === o.orderId}
                                            onClick={() =>
                                                void setPrint(o, "sent")
                                            }
                                        >
                                            Sent to the printer
                                        </Button>
                                    )}
                                    {o.printStatus === "sent" && (
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            disabled={busy === o.orderId}
                                            onClick={() =>
                                                void setPrint(o, "printed")
                                            }
                                        >
                                            Printed
                                        </Button>
                                    )}
                                    {(o.printStatus === "sent" ||
                                        o.printStatus === "printed") && (
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            disabled={busy === o.orderId}
                                            onClick={() =>
                                                void setPrint(o, "posted")
                                            }
                                        >
                                            Posted by the printer
                                        </Button>
                                    )}
                                </div>
                            )}
                            <ParcelLine
                                o={o}
                                orders={orders}
                                parcel={parcels.find((p) => p.parcelId === o.parcelId)}
                                others={isOpen(o) && !o.parcelId ? sameAddress(o).filter((x) => !x.parcelId) : []}
                                busy={busy}
                                onPlan={(ids) => setPlanning({ orderId: o.orderId, ids })}
                                onUndo={(id) => void parcelAction(`mutation ($id: String!) { r: cancelParcel(parcelId: $id) }`, id, "Parcel plan undone")}
                                onWaive={(id) => void parcelAction(`mutation ($id: String!) { r: waiveExtraPostage(parcelId: $id) }`, id, "The payment link is withdrawn: you cover the extra postage")}
                            />
                            {planning?.orderId === o.orderId && (
                                <ParcelPanel
                                    o={o}
                                    candidates={sameAddress(o).filter((x) => !x.parcelId || x.parcelId === o.parcelId)}
                                    startIds={planning.ids}
                                    onClose={() => setPlanning(null)}
                                    onDone={async () => {
                                        setPlanning(null);
                                        await load();
                                    }}
                                />
                            )}
                            {o.checkShipping && (
                                <p className="mt-1 text-sm font-medium text-red-700">
                                    Overseas address but only the postage within{" "}
                                    {home.name} was paid: check before sending.
                                </p>
                            )}
                            {o.status !== "cancelled" &&
                                o.status !== "sent" && (
                                    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                                        <input
                                            aria-label="Carrier"
                                            placeholder="Carrier"
                                            className="w-32 rounded border border-black bg-white p-1"
                                            value={e.carrier}
                                            onChange={(ev) =>
                                                setEdits({
                                                    ...edits,
                                                    [o.orderId]: {
                                                        ...e,
                                                        carrier:
                                                            ev.target.value,
                                                    },
                                                })
                                            }
                                        />
                                        <input
                                            aria-label="Tracking number"
                                            placeholder={o.parcelId ? "Tracking numbers" : "Tracking number"}
                                            className="w-48 rounded border border-black bg-white p-1"
                                            value={e.trackingNumber}
                                            onChange={(ev) =>
                                                setEdits({
                                                    ...edits,
                                                    [o.orderId]: {
                                                        ...e,
                                                        trackingNumber:
                                                            ev.target.value,
                                                    },
                                                })
                                            }
                                        />
                                        {o.status === "to-pack" && (
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                disabled={busy === o.orderId}
                                                onClick={() =>
                                                    void move(o, "packed")
                                                }
                                            >
                                                Mark packed
                                            </Button>
                                        )}
                                        <Button
                                            size="sm"
                                            disabled={busy === o.orderId}
                                            onClick={() => void move(o, "sent")}
                                        >
                                            {(parcels.find((p) => p.parcelId === o.parcelId)?.orderIds.length ?? 0) > 1
                                                ? "Mark the parcel sent and email the buyer"
                                                : "Mark sent and email the buyer"}
                                        </Button>
                                    </div>
                                )}
                            {o.status === "sent" && (
                                <p className="mt-1 text-sm text-neutral-600">
                                    Sent{" "}
                                    {o.sentAt
                                        ? new Date(o.sentAt).toLocaleDateString(
                                              DATE_LOCALE,
                                          )
                                        : ""}
                                    {o.trackingNumber
                                        ? ` · ${o.carrier} ${o.trackingNumber}`
                                        : ""}
                                </p>
                            )}
                        </div>
                    );
                })}
            </div>
        </DashboardContent>
    );
}

/** Under an order: the parcel it is in (with what was settled), or a nudge when other orders go to the same address. */
function ParcelLine({
    o,
    orders,
    parcel,
    others,
    busy,
    onPlan,
    onUndo,
    onWaive,
}: {
    o: Order;
    orders: Order[];
    parcel?: Parcel;
    others: Order[];
    busy: string;
    onPlan: (ids: string[]) => void;
    onUndo: (parcelId: string) => void;
    onWaive: (parcelId: string) => void;
}) {
    const money = useMoney();
    const open = isOpen(o);
    if (!parcel) {
        if (!open) return null;
        return (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm" data-testid="parcel-none">
                {others.length > 0 && (
                    <span className="font-medium" data-testid="parcel-same-address">
                        {others.length === 1 ? "1 other open order goes" : `${others.length} other open orders go`} to
                        this address ({others.map((x) => x.item).join(", ")}).
                    </span>
                )}
                <Button size="sm" variant="outline" onClick={() => onPlan([o.orderId, ...others.map((x) => x.orderId)])}>
                    Parcels and postage…
                </Button>
            </div>
        );
    }
    const with_ = parcel.orderIds.filter((id) => id !== o.orderId).map((id) => orders.find((x) => x.orderId === id)?.item || "an order");
    const touched = parcel.refunded > 0 || parcel.extra?.status === "paid";
    const diff = postageDifference(parcel.postage, parcel.paid);
    return (
        <div className="mt-2 rounded border border-dashed p-2 text-sm" data-testid="parcel">
            <p>
                <strong>
                    {parcel.parcels === 1 ? "One parcel" : `${parcel.parcels} parcels`}
                </strong>
                {with_.length > 0 && <> with {with_.join(", ")}</>} · postage {money(parcel.postage)} (paid at checkout {money(parcel.paid)})
                {parcel.refunded > 0 && <> · refunded {money(parcel.refunded)}</>}
                {parcel.extra?.status === "asked" && (
                    <span className="font-medium text-red-700" data-testid="parcel-extra-asked">
                        {" "}· extra {money(parcel.extra.amount)} asked for, not paid yet
                    </span>
                )}
                {parcel.extra?.status === "paid" && <> · extra {money(parcel.extra.amount)} paid</>}
                {parcel.extra?.status === "cancelled" && diff > 0 && <> · extra {money(diff)} covered by you</>}
                {parcel.action === "none" && !parcel.extra && diff > 0 && <> · extra {money(diff)} covered by you</>}
                {parcel.action === "none" && diff < 0 && <> · {money(-diff)} less than paid, not refunded</>}
                {parcel.emailedAt && <span className="text-neutral-500"> · buyer emailed {new Date(parcel.emailedAt).toLocaleDateString(DATE_LOCALE)}</span>}
            </p>
            {open && (
                <div className="mt-1 flex flex-wrap gap-2">
                    {!touched && (
                        <Button size="sm" variant="outline" disabled={busy === parcel.parcelId} onClick={() => onPlan(parcel.orderIds)}>
                            Change…
                        </Button>
                    )}
                    {!touched && (
                        <Button size="sm" variant="outline" disabled={busy === parcel.parcelId} onClick={() => onUndo(parcel.parcelId)}>
                            Undo
                        </Button>
                    )}
                    {parcel.extra?.status === "asked" && (
                        <Button size="sm" variant="outline" disabled={busy === parcel.parcelId} onClick={() => onWaive(parcel.parcelId)}>
                            We will cover it (withdraw the payment link)
                        </Button>
                    )}
                </div>
            )}
        </div>
    );
}

/**
 * Plans how orders are posted: which of the buyer's open orders to this address go together, in how many parcels, and
 * what that costs. The postage difference can be refunded or asked for, and the buyer emailed words the owner can change.
 */
function ParcelPanel({
    o,
    candidates,
    startIds,
    onClose,
    onDone,
}: {
    o: Order;
    candidates: Order[];
    startIds: string[];
    onClose: () => void;
    onDone: () => Promise<void>;
}) {
    const fetch = useGraphQLFetch();
    const { toast } = useToast();
    const siteinfo = useContext(SiteInfoContext);
    const money = useMoney();
    const all = [o, ...candidates];
    const [ids, setIds] = useState<string[]>(startIds.filter((id) => all.some((x) => x.orderId === id)));
    const [count, setCount] = useState(1);
    const chosen = all.filter((x) => ids.includes(x.orderId));
    const paid = roundMoney(chosen.reduce((s, x) => s + (Number(x.shippingPaid) || 0), 0));
    const [cost, setCost] = useState(String(paid.toFixed(2)));
    const diff = postageDifference(Number(cost), paid);
    const [choice, setChoice] = useState<"settle" | "none">("settle");
    const action: "none" | "refund" | "ask" = choice === "none" || diff === 0 ? "none" : diff < 0 ? "refund" : "ask";
    const [email, setEmail] = useState(true);
    const [edited, setEdited] = useState(false);
    const suggested = parcelMessage({
        name: (o.buyerName || o.shipTo?.name || "").split(" ")[0],
        items: chosen.map((x) => x.item),
        parcels: count,
        postage: Number(cost) || 0,
        paid,
        action,
        site: siteinfo?.title || "",
        currency: siteinfo.currencyISOCode || "aud",
    });
    const [subject, setSubject] = useState(suggested.subject);
    const [message, setMessage] = useState(suggested.message);
    const [busy, setBusy] = useState(false);
    // The suggested words follow the numbers until the owner changes them.
    useEffect(() => {
        if (!edited) {
            setSubject(suggested.subject);
            setMessage(suggested.message);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [suggested.subject, suggested.message, edited]);

    const valid = chosen.length > 0 && count >= 1 && count <= MAX_PARCELS && cost.trim() !== "" && Number(cost) >= 0;
    const label =
        action === "refund"
            ? `Refund ${money(-diff)}${email ? " and email the buyer" : ""}`
            : action === "ask"
              ? `Email the buyer a link to pay ${money(diff)}`
              : email
                ? "Save and email the buyer"
                : "Save";

    const save = async () => {
        if (action === "refund" && !window.confirm(`Refund ${money(-diff)} to the buyer's card now?`)) return;
        if (action === "ask" && !message.includes(PAY_LINK) && !window.confirm(`The words have no ${PAY_LINK}: the payment button will go at the end. Send?`)) return;
        setBusy(true);
        try {
            await fetch
                .setPayload({
                    query: `mutation ($ids: [String!]!, $n: Int!, $p: Float!, $a: String!, $e: Boolean, $s: String, $m: String) { r: planParcel(orderIds: $ids, parcels: $n, postage: $p, action: $a, email: $e, subject: $s, message: $m) }`,
                    variables: { ids, n: count, p: Number(cost), a: action, e: action === "ask" ? true : email, s: subject, m: message },
                })
                .build()
                .exec();
            toast({ title: action === "refund" ? "Refunded and saved" : action === "ask" ? "Payment link sent" : "Saved" });
            await onDone();
        } catch (err: any) {
            toast({ title: TOAST_TITLE_ERROR, description: err.message, variant: "destructive" });
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="mt-2 space-y-2 rounded border border-black p-3 text-sm" data-testid="parcel-panel">
            <div className="flex items-baseline justify-between gap-2">
                <strong>Parcels and postage</strong>
                <button type="button" className="underline" onClick={onClose}>
                    Close
                </button>
            </div>
            {all.length > 1 && (
                <fieldset className="space-y-1">
                    <legend className="font-medium">Post together (same buyer, same address, not sent yet)</legend>
                    {all.map((x) => (
                        <label key={x.orderId} className="flex items-center gap-2">
                            <input
                                type="checkbox"
                                checked={ids.includes(x.orderId)}
                                disabled={x.orderId === o.orderId}
                                onChange={(e) => setIds(e.target.checked ? [...ids, x.orderId] : ids.filter((id) => id !== x.orderId))}
                            />
                            {x.item} · {new Date(x.date).toLocaleDateString(DATE_LOCALE)} · postage paid {money(x.shippingPaid)}
                        </label>
                    ))}
                </fieldset>
            )}
            <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1">
                    Parcels
                    <input
                        aria-label="Parcels"
                        type="number"
                        min={1}
                        max={MAX_PARCELS}
                        className="w-16 rounded border border-black bg-white p-1"
                        value={count}
                        onChange={(e) => setCount(Math.max(1, Math.min(MAX_PARCELS, Math.floor(Number(e.target.value) || 1))))}
                    />
                </label>
                <label className="flex items-center gap-1">
                    Postage it costs in all, {(siteinfo.currencyISOCode || "aud").toUpperCase()}
                    <input
                        aria-label="Postage it costs"
                        type="number"
                        min={0}
                        step="0.01"
                        className="w-24 rounded border border-black bg-white p-1"
                        value={cost}
                        onChange={(e) => setCost(e.target.value)}
                    />
                </label>
                <span data-testid="parcel-difference">
                    Paid at checkout {money(paid)}
                    {diff > 0 ? ` · ${money(diff)} more needed` : diff < 0 ? ` · ${money(-diff)} less than paid` : " · the same"}
                </span>
            </div>
            {diff !== 0 && (
                <fieldset className="space-y-1">
                    <label className="flex items-center gap-2">
                        <input type="radio" name={`settle-${o.orderId}`} checked={choice === "settle"} onChange={() => setChoice("settle")} />
                        {diff < 0
                            ? `Refund the difference of ${money(-diff)} to their card (a credit note is emailed to them)`
                            : `Ask them to pay the extra ${money(diff)} (they are emailed a payment link)`}
                    </label>
                    <label className="flex items-center gap-2">
                        <input type="radio" name={`settle-${o.orderId}`} checked={choice === "none"} onChange={() => setChoice("none")} />
                        {diff < 0 ? "Keep it (no refund)" : "We cover it (nothing more to pay)"}
                    </label>
                </fieldset>
            )}
            <label className="flex items-center gap-2">
                <input type="checkbox" checked={action === "ask" || email} disabled={action === "ask"} onChange={(e) => setEmail(e.target.checked)} />
                Email the buyer{action === "ask" ? " (needed for the payment link)" : ""}
            </label>
            {(email || action === "ask") && (
                <div className="space-y-1">
                    <input
                        aria-label="Subject"
                        className="w-full rounded border border-black bg-white p-1"
                        value={subject}
                        onChange={(e) => {
                            setEdited(true);
                            setSubject(e.target.value);
                        }}
                    />
                    <textarea
                        aria-label="Message"
                        rows={9}
                        className="w-full rounded border border-black bg-white p-1"
                        value={message}
                        onChange={(e) => {
                            setEdited(true);
                            setMessage(e.target.value);
                        }}
                    />
                    <p className="text-xs text-neutral-600">
                        {action === "ask" ? `${PAY_LINK} becomes the payment button. ` : ""}
                        {edited ? (
                            <button type="button" className="underline" onClick={() => setEdited(false)}>
                                Use the suggested words again
                            </button>
                        ) : (
                            "The words follow the numbers above until you change them."
                        )}
                    </p>
                </div>
            )}
            <Button size="sm" disabled={busy || !valid} onClick={() => void save()}>
                {label}
            </Button>
        </div>
    );
}
