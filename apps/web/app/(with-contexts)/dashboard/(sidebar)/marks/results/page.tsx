"use client";

import { useContext, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import DashboardContent from "@components/admin/dashboard-content";
import { AddressContext } from "@components/contexts";
import { DATE_LOCALE, FetchBuilder } from "@courselit/utils";
import { DEFAULT_GRADE_BANDS, gradeFor, type GradeBand } from "@/lib/grades";

interface Mark {
    courseId: string;
    courseTitle: string;
    assessmentId: string;
    title: string;
    category: string;
    weight: number;
    maxMark: number;
    value: number;
}

/**
 * A results statement for the signed-in student: every released mark, the weighted total and the grade for each course,
 * ready to print or save as PDF. It lists only released marks and is not a certificate or an accredited transcript.
 */
export default function ResultsStatement() {
    const address = useContext(AddressContext);
    const [marks, setMarks] = useState<Mark[]>([]);
    const [bands, setBands] = useState<GradeBand[]>(DEFAULT_GRADE_BANDS);
    const [courseBands, setCourseBands] = useState<Record<string, GradeBand[]>>({});
    const [who, setWho] = useState<{ name: string; email: string; issuer: string; abn: string; businessNumber: string } | null>(null);
    // ?user=<id>: staff issuing a statement for a student (released marks, in the courses the staff member can see).
    const forUser = useSearchParams()?.get("user") || "";
    const [error, setError] = useState("");

    useEffect(() => {
        (async () => {
            const ask = async (query: string) =>
                new FetchBuilder().setUrl(`${address.backend}/api/graph`).setPayload({ query }).setIsGraphQLEndpoint(true).build().exec();
            try {
                const r = forUser
                    ? await new FetchBuilder()
                          .setUrl(`${address.backend}/api/graph`)
                          .setPayload({
                              query: `query ($u: String!) { m: getStudentMarks(userId: $u) g: getGradeBands h: getResultsHeader s: getStudentHeader(userId: $u) }`,
                              variables: { u: forUser },
                          })
                          .setIsGraphQLEndpoint(true)
                          .build()
                          .exec()
                    : await ask(`query { m: getMyMarks g: getGradeBands h: getResultsHeader }`);
                setMarks(r.m ?? []);
                if (r.g?.bands?.length) setBands(r.g.bands);
                setCourseBands(r.g?.courses ?? {});
                // For staff the statement names the student; "issued by" is still the business.
                setWho(r.h ? { ...r.h, ...(r.s ? { name: r.s.name, email: r.s.email } : {}) } : null);
            } catch (e: any) {
                setMarks([]);
                setError(forUser ? e?.message || "You cannot issue a statement for this student." : "");
            }
        })();
    }, [address.backend, forUser]);

    const byCourse = marks.reduce<Record<string, Mark[]>>((groups, mark) => {
        (groups[mark.courseId] ??= []).push(mark);
        return groups;
    }, {});

    return (
        <DashboardContent breadcrumbs={[{ label: "My Marks", href: "/dashboard/marks" }, { label: "Results statement", href: "#" }]}>
            <div className="mx-auto max-w-3xl space-y-6 bg-white p-6 text-black print:p-0" data-testid="results-statement">
                <div className="flex items-start justify-between print:hidden">
                    <p className="text-sm text-neutral-600">Check it, then print it or save it as a PDF.</p>
                    <button type="button" className="rounded-md border border-black bg-white px-3 py-1.5 text-sm hover:bg-neutral-200" onClick={() => window.print()}>
                        Print / save as PDF
                    </button>
                </div>
                <header>
                    <h1 className="text-3xl font-semibold">Results statement</h1>
                    {who && (
                        <p className="mt-1 text-sm">
                            <strong>{who.name}</strong> ({who.email})
                            <br />
                            Issued {new Date().toLocaleDateString(DATE_LOCALE, { day: "numeric", month: "long", year: "numeric" })} by {who.issuer}
                            {who.abn ? `, ${who.businessNumber} ${who.abn}` : ""}
                        </p>
                    )}
                </header>
                {error && <p role="alert" className="text-red-700">{error}</p>}
                {Object.values(byCourse).length === 0 && !error && (
                    <p>{forUser ? "No marks have been released to this student in the courses you can see." : "No marks have been released to you yet."}</p>
                )}
                {Object.values(byCourse).map((group) => {
                    const weighted = group.filter((m) => m.weight > 0);
                    const sum = weighted.reduce((t, m) => t + m.weight, 0);
                    const total = sum ? (weighted.reduce((t, m) => t + (m.value / m.maxMark) * m.weight, 0) / sum) * 100 : null;
                    const courseBandList = courseBands[group[0].courseId] ?? bands;
                    const grade = gradeFor(total, courseBandList);
                    return (
                        <section key={group[0].courseId} className="break-inside-avoid">
                            <h2 className="text-xl font-semibold">{group[0].courseTitle}</h2>
                            <table className="mt-1 w-full border-collapse text-sm">
                                <thead>
                                    <tr className="border-b border-black text-left">
                                        <th className="p-1">Assessment</th>
                                        <th className="p-1 text-right">Mark</th>
                                        <th className="p-1 text-right">%</th>
                                        <th className="p-1 text-right">Weight</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {group.map((m) => (
                                        <tr key={m.assessmentId} className="border-b border-neutral-300">
                                            <td className="p-1">{m.title}</td>
                                            <td className="p-1 text-right">{m.value} / {m.maxMark}</td>
                                            <td className="p-1 text-right">{Math.round((m.value / m.maxMark) * 1000) / 10}%</td>
                                            <td className="p-1 text-right">{m.weight ? `${m.weight}%` : "–"}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            {total !== null && (
                                <p className="mt-1 text-sm">
                                    Weighted total: <strong>{Math.round(total * 10) / 10}%</strong>
                                    {grade && <> · Grade <strong>{grade.grade}</strong>{grade.label ? ` (${grade.label})` : ""}</>}
                                    <br />
                                    <span className="text-xs text-neutral-600">Grades for this course: {courseBandList.map((b) => `${b.grade} ${b.min}%+`).join(", ")}.</span>
                                </p>
                            )}
                        </section>
                    );
                })}
                <footer className="border-t pt-2 text-xs text-neutral-600">
                    Only released marks are shown. This statement is not an accredited transcript.
                </footer>
            </div>
        </DashboardContent>
    );
}
