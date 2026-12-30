"use client";

import { useContext, useEffect, useState } from "react";
import DashboardContent from "@components/admin/dashboard-content";
import { AddressContext } from "@components/contexts";
import { FetchBuilder } from "@courselit/utils";
import MarksMaster from "./master";
import MyMarks from "./my-marks";

/**
 * Marks. Staff (mentors, course owners, admins) get the master repository for their courses;
 * everyone sees their own released marks.
 */
export default function MarksPage() {
    const address = useContext(AddressContext);
    const [courses, setCourses] = useState<{ courseId: string; title: string }[]>([]);
    const [loaded, setLoaded] = useState(false);

    useEffect(() => {
        (async () => {
            try {
                const response = await new FetchBuilder()
                    .setUrl(`${address.backend}/api/graph`)
                    .setPayload({ query: `query { o: getMarksOverview }` })
                    .setIsGraphQLEndpoint(true)
                    .build()
                    .exec();
                setCourses(response.o?.courses ?? []);
            } catch {
                setCourses([]);
            } finally {
                setLoaded(true);
            }
        })();
    }, [address.backend]);

    return (
        <DashboardContent breadcrumbs={[{ label: "My Marks", href: "#" }]}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h1 className="text-3xl font-semibold tracking-tight">My Marks</h1>
                <a className="text-sm underline" href="/dashboard/marks/attendance">My attendance</a>
            </div>
            {loaded && courses.length > 0 && (
                <MarksMaster courses={courses} reloadKey={0} />
            )}
            <MyMarks />
            {loaded && courses.length === 0 && (
                <p className="text-sm text-muted-foreground">
                    Marks that have been released to you will appear here.
                </p>
            )}
        </DashboardContent>
    );
}
