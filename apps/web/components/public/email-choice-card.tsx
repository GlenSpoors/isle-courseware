"use client";

import { useContext, useEffect, useState } from "react";
import Link from "next/link";
import { AddressContext, ProfileContext } from "@components/contexts";
import { Card, CardContent, CardHeader, CardTitle } from "@components/ui/card";
import { Checkbox, useToast } from "@courselit/components-library";
import { FetchBuilder } from "@courselit/utils";
import { PROFILE_EMAIL_PREFERENCES, PROFILE_EMAIL_PREFERENCES_NEWSLETTER_OPTION_TEXT, TOAST_TITLE_ERROR } from "@ui-config/strings";

/** The one tick over all news and notification emails; at the top of the Notifications page, above what each one is about. */
export default function EmailChoiceCard() {
    const address = useContext(AddressContext);
    const { profile } = useContext(ProfileContext);
    const { toast } = useToast();
    const [on, setOn] = useState<boolean | null>(null);
    const id = profile?.userId;

    const ask = async (query: string, variables: object) =>
        (await new FetchBuilder().setUrl(`${address.backend}/api/graph`).setPayload({ query, variables }).setIsGraphQLEndpoint(true).build().exec()) as any;

    useEffect(() => {
        if (!id || !address.backend) return;
        let gone = false;
        ask(`query ($id: String!) { user: getUser(userId: $id) { subscribedToUpdates } }`, { id })
            .then((r) => !gone && r?.user && setOn(!!r.user.subscribedToUpdates))
            .catch(() => {});
        return () => {
            gone = true;
        };
    }, [id, address.backend]);

    const save = async (next: boolean) => {
        setOn(next);
        try {
            await ask(`mutation ($id: ID!, $on: Boolean) { user: updateUser(userData: { id: $id, subscribedToUpdates: $on }) { subscribedToUpdates } }`, { id, on: next });
        } catch (err: any) {
            setOn(!next);
            toast({ title: TOAST_TITLE_ERROR, description: err.message, variant: "destructive" });
        }
    };

    if (on === null) return null;
    return (
        <Card className="mt-4" data-testid="email-choice">
            <CardHeader>
                <CardTitle>{PROFILE_EMAIL_PREFERENCES}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
                <div className="flex items-center gap-3">
                    <Checkbox aria-label={PROFILE_EMAIL_PREFERENCES_NEWSLETTER_OPTION_TEXT} checked={on} onChange={(v: boolean | "indeterminate") => save(v === true)} />
                    <span>{PROFILE_EMAIL_PREFERENCES_NEWSLETTER_OPTION_TEXT}</span>
                </div>
                <p className="text-muted-foreground">
                    {on ? "Untick it to stop them all, with the notification emails below." : "Off: the emails ticked below do not come either."} Sign-in codes,
                    receipts and messages about your account always come.{" "}
                    <Link className="underline" href="/dashboard/profile">
                        My profile
                    </Link>
                </p>
            </CardContent>
        </Card>
    );
}
