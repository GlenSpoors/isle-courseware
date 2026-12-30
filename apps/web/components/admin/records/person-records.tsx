"use client";

import { useContext } from "react";
import { ProfileContext } from "@components/contexts";
import { Card, CardContent, CardHeader, CardTitle } from "@components/ui/card";
import { UIConstants } from "@courselit/common-models";
import { checkPermission } from "@courselit/utils";
import RecordsTable from "./records-table";

const { permissions } = UIConstants;

/** On a person's page, for the people who run the site: what they accepted, and what they opened. */
export default function PersonRecords({ userId }: { userId: string }) {
    const { profile } = useContext(ProfileContext);
    if (
        !profile?.permissions ||
        !checkPermission(profile.permissions, [permissions.manageSettings])
    ) {
        return null;
    }
    return (
        <>
            <Card>
                <CardHeader>
                    <CardTitle>Terms accepted</CardTitle>
                </CardHeader>
                <CardContent>
                    <RecordsTable which="acceptance" userId={userId} />
                </CardContent>
            </Card>
            <Card>
                <CardHeader>
                    <CardTitle>Opened and signed in</CardTitle>
                </CardHeader>
                <CardContent>
                    <RecordsTable which="access" userId={userId} />
                </CardContent>
            </Card>
            <Card>
                <CardHeader>
                    <CardTitle>Personal copies</CardTitle>
                </CardHeader>
                <CardContent>
                    <RecordsTable which="copy" userId={userId} />
                </CardContent>
            </Card>
        </>
    );
}
