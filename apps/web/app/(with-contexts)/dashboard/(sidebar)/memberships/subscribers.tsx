"use client";

import { planPriceText } from "@courselit/utils";
import { useContext, useEffect, useState } from "react";
import { SiteInfoContext } from "@components/contexts";
import { Button } from "@/components/ui/button";
import { useToast } from "@courselit/components-library";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import { TOAST_TITLE_ERROR } from "@ui-config/strings";

type Subscriber = { membershipId: string; name: string; email: string; planId: string; paying: boolean; ending: boolean };
type Plan = { planId: string; name: string; type: string; subscriptionMonthlyAmount?: number; subscriptionYearlyAmount?: number };

/** The people on a membership, and moving one of them to another of its plans. */
export function Subscribers({ communityId, plans, onMoved }: { communityId: string; plans: Plan[]; onMoved: () => void }) {
    const currency = useContext(SiteInfoContext).currencyISOCode || "aud";
    const fetch = useGraphQLFetch();
    const { toast } = useToast();
    const [people, setPeople] = useState<Subscriber[] | null>(null);
    const [moving, setMoving] = useState<{ person: Subscriber; planId: string; chargeNow: boolean } | null>(null);
    const [busy, setBusy] = useState(false);
    const targets = plans.filter((p) => p.type === "subscription");

    const load = async () => {
        try {
            const r = await fetch.setPayload({ query: `query ($c: String!) { s: getTierSubscribers(communityId: $c) }`, variables: { c: communityId } }).build().exec();
            setPeople(r?.s?.people ?? []);
        } catch (err: any) {
            toast({ title: TOAST_TITLE_ERROR, description: err.message, variant: "destructive" });
            setPeople([]);
        }
    };
    useEffect(() => {
        void load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [communityId]);

    const move = async () => {
        if (!moving) return;
        setBusy(true);
        try {
            await fetch
                .setPayload({
                    query: `mutation ($m: String!, $p: String!, $c: Boolean!) { r: changeSubscriberPlan(membershipId: $m, planId: $p, chargeNow: $c) }`,
                    variables: { m: moving.person.membershipId, p: moving.planId, c: moving.chargeNow },
                })
                .build()
                .exec();
            toast({ title: "Moved", description: "Their access has changed and they have been emailed." });
            setMoving(null);
            await load();
            onMoved();
        } catch (err: any) {
            toast({ title: TOAST_TITLE_ERROR, description: err.message, variant: "destructive" });
        } finally {
            setBusy(false);
        }
    };

    if (people === null) return <p className="text-sm text-neutral-500">Loading…</p>;
    if (!people.length) return <p className="text-sm text-neutral-500">Nobody is on a paid plan of this membership yet.</p>;
    return (
        <div className="space-y-2" data-testid="subscribers">
            <table className="w-full text-sm">
                <tbody>
                    {people.map((person) => {
                        const plan = plans.find((p) => p.planId === person.planId);
                        const open = moving?.person.membershipId === person.membershipId;
                        return (
                            <tr key={person.membershipId} className="border-b align-top" data-testid="subscriber" data-email={person.email}>
                                <td className="py-2 pr-3">
                                    {person.name || person.email}
                                    <div className="text-neutral-500">{person.email}</div>
                                </td>
                                <td className="py-2 pr-3">
                                    {plan ? `${plan.name} (${planPriceText(plan, currency)})` : "an archived plan"}
                                    <div className="text-neutral-500">{person.ending ? "set to end" : person.paying ? "pays through Stripe" : "no payment attached"}</div>
                                </td>
                                <td className="py-2">
                                    {!open && !person.ending && targets.some((p) => p.planId !== person.planId) && (
                                        <Button type="button" size="sm" variant="outline" onClick={() => setMoving({ person, planId: targets.find((p) => p.planId !== person.planId)!.planId, chargeNow: true })}>
                                            Move to another plan…
                                        </Button>
                                    )}
                                    {open && moving && (
                                        <div className="space-y-2" data-testid="move-form">
                                            <label className="block">
                                                New plan
                                                <select className="ml-2 rounded border p-1" aria-label="New plan" value={moving.planId} onChange={(e) => setMoving({ ...moving, planId: e.target.value })}>
                                                    {targets.filter((p) => p.planId !== person.planId).map((p) => (
                                                        <option key={p.planId} value={p.planId}>
                                                            {p.name} ({planPriceText(p, currency)})
                                                        </option>
                                                    ))}
                                                </select>
                                            </label>
                                            {person.paying && (
                                                <fieldset className="space-y-1">
                                                    <label className="flex gap-2">
                                                        <input type="radio" checked={moving.chargeNow} onChange={() => setMoving({ ...moving, chargeNow: true })} />
                                                        Charge or credit the difference now
                                                    </label>
                                                    <label className="flex gap-2">
                                                        <input type="radio" checked={!moving.chargeNow} onChange={() => setMoving({ ...moving, chargeNow: false })} />
                                                        No charge today; the new price from their next payment (between monthly and yearly, Stripe starts the new period today)
                                                    </label>
                                                </fieldset>
                                            )}
                                            <p className="text-neutral-600">What they can open changes at once, either way.</p>
                                            <div className="flex gap-2">
                                                <Button type="button" size="sm" disabled={busy} onClick={() => void move()}>
                                                    {busy ? "Moving…" : "Move them"}
                                                </Button>
                                                <Button type="button" size="sm" variant="outline" onClick={() => setMoving(null)}>
                                                    Cancel
                                                </Button>
                                            </div>
                                        </div>
                                    )}
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}
