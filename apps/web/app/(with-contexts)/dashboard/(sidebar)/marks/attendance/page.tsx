"use client";

import { useContext, useEffect, useState } from "react";
import DashboardContent from "@components/admin/dashboard-content";
import { AddressContext } from "@components/contexts";
import { DATE_LOCALE, FetchBuilder } from "@courselit/utils";

interface Row {
    title: string;
    date: string;
    status: string;
}
interface CourseAttendance {
    courseId: string;
    courseTitle: string;
    sessions: Row[];
    percent: number | null;
    present: number;
    late: number;
    absent: number;
    excused: number;
    notMarked: number;
}

const LABEL: Record<string, string> = {
    present: "Present",
    late: "Late",
    absent: "Absent",
    excused: "Excused",
    "": "Not marked yet",
};
const COLOUR: Record<string, string> = {
    present: "text-green-700",
    late: "text-amber-700",
    absent: "text-red-700",
    excused: "text-neutral-600",
    "": "text-neutral-500",
};

/**
 * A student's own attendance for each course they are in that has meetings (staff can hide it per course on the Class page).
 * "Attended" counts present and late; excused and not-yet-marked meetings are left out of the percentage.
 */
export default function MyAttendancePage() {
    const address = useContext(AddressContext);
    const [courses, setCourses] = useState<CourseAttendance[] | null>(null);

    useEffect(() => {
        (async () => {
            try {
                const r = await new FetchBuilder()
                    .setUrl(`${address.backend}/api/graph`)
                    .setPayload({ query: `query { a: getMyAttendance }` })
                    .setIsGraphQLEndpoint(true)
                    .build()
                    .exec();
                setCourses(r.a ?? []);
            } catch {
                setCourses([]);
            }
        })();
    }, [address.backend]);

    return (
        <DashboardContent
            breadcrumbs={[
                { label: "My Marks", href: "/dashboard/marks" },
                { label: "My attendance", href: "#" },
            ]}
        >
            <div
                className="mx-auto max-w-3xl space-y-6"
                data-testid="my-attendance"
            >
                <h1 className="text-3xl font-semibold">My attendance</h1>
                <p className="text-sm text-muted-foreground">
                    Your attendance at the meetings of your courses, as marked
                    by your teachers. Attended counts present and late; excused
                    meetings and ones not marked yet are left out of the
                    percentage. If something looks wrong, tell your teacher.
                </p>
                {courses === null && <p>Loading…</p>}
                {courses && courses.length === 0 && (
                    <p>No attendance has been recorded for your courses yet.</p>
                )}
                {(courses ?? []).map((c) => (
                    <section
                        key={c.courseId}
                        className="rounded-md border bg-white p-4 text-black"
                        data-testid="attendance-course"
                    >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h2 className="text-xl font-semibold">
                                {c.courseTitle}
                            </h2>
                            <span
                                className="text-sm"
                                data-testid="attendance-summary"
                            >
                                {c.percent === null ? (
                                    "Nothing counted yet"
                                ) : (
                                    <strong>{c.percent}% attended</strong>
                                )}
                                {" · "}
                                {c.present} present, {c.late} late, {c.absent}{" "}
                                absent, {c.excused} excused
                                {c.notMarked
                                    ? `, ${c.notMarked} not marked yet`
                                    : ""}
                            </span>
                        </div>
                        <table className="mt-2 w-full border-collapse text-sm">
                            <thead>
                                <tr className="border-b text-left">
                                    <th className="p-1">Meeting</th>
                                    <th className="p-1">Date</th>
                                    <th className="p-1">Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {c.sessions.map((s, i) => (
                                    <tr key={i} className="border-b">
                                        <td className="p-1">{s.title}</td>
                                        <td className="p-1">
                                            {s.date
                                                ? new Date(
                                                      s.date + "T00:00:00",
                                                  ).toLocaleDateString(DATE_LOCALE)
                                                : "–"}
                                        </td>
                                        <td
                                            className={`p-1 font-medium ${COLOUR[s.status] ?? ""}`}
                                        >
                                            {LABEL[s.status] ?? s.status}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </section>
                ))}
            </div>
        </DashboardContent>
    );
}
