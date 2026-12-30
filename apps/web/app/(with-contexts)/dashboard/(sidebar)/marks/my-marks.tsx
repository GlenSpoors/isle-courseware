"use client";

import { useCallback, useContext, useEffect, useState } from "react";
import { AddressContext } from "@components/contexts";
import { FetchBuilder } from "@courselit/utils";
import { DEFAULT_GRADE_BANDS, gradeFor, type GradeBand } from "@/lib/grades";

interface MyMark {
    courseId: string;
    courseTitle: string;
    assessmentId: string;
    title: string;
    category: string;
    weight: number;
    maxMark: number;
    value: number;
    note: string;
}

/** A student's own released marks, grouped by course. Renders nothing if there are none. */
export default function MyMarks() {
    const address = useContext(AddressContext);
    const [marks, setMarks] = useState<MyMark[]>([]);
    const [bands, setBands] = useState<GradeBand[]>(DEFAULT_GRADE_BANDS);
    const [courseBands, setCourseBands] = useState<Record<string, GradeBand[]>>({});

    const load = useCallback(async () => {
        try {
            const response = await new FetchBuilder()
                .setUrl(`${address.backend}/api/graph`)
                .setPayload({ query: `query { m: getMyMarks }` })
                .setIsGraphQLEndpoint(true)
                .build()
                .exec();
            setMarks(response.m ?? []);
            const g = await new FetchBuilder()
                .setUrl(`${address.backend}/api/graph`)
                .setPayload({ query: `query { g: getGradeBands }` })
                .setIsGraphQLEndpoint(true)
                .build()
                .exec();
            if (g.g?.bands?.length) setBands(g.g.bands);
            setCourseBands(g.g?.courses ?? {});
        } catch {
            setMarks([]);
        }
    }, [address.backend]);

    useEffect(() => {
        void load();
    }, [load]);

    if (!marks.length) return null;

    const byCourse = marks.reduce<Record<string, MyMark[]>>((groups, mark) => {
        (groups[mark.courseId] ??= []).push(mark);
        return groups;
    }, {});

    return (
        <section className="mt-6 space-y-6" data-testid="my-marks">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-2xl font-semibold">My marks</h2>
                <a className="text-sm underline" href="/dashboard/marks/results">Printable results statement</a>
            </div>
            {Object.values(byCourse).map((group) => {
                const weighted = group.filter((m) => m.weight > 0);
                const weightSum = weighted.reduce((t, m) => t + m.weight, 0);
                const total = weightSum
                    ? (weighted.reduce(
                          (t, m) => t + (m.value / m.maxMark) * m.weight,
                          0,
                      ) /
                          weightSum) *
                      100
                    : null;
                return (
                    <div key={group[0].courseId}>
                        <h3 className="mb-1 text-lg font-semibold">
                            {group[0].courseTitle}
                        </h3>
                        <table className="w-full max-w-3xl border-collapse text-sm">
                            <thead>
                                <tr className="border-b border-black text-left">
                                    <th className="p-2">Assessment</th>
                                    <th className="p-2">Category</th>
                                    <th className="p-2 text-right">Mark</th>
                                    <th className="p-2 text-right">%</th>
                                    <th className="p-2 text-right">Weight</th>
                                </tr>
                            </thead>
                            <tbody>
                                {group.map((m) => (
                                    <tr
                                        key={m.assessmentId}
                                        className="border-b border-neutral-300"
                                    >
                                        <td className="p-2">
                                            {m.title}
                                            {m.note && (
                                                <span className="block text-xs text-muted-foreground">
                                                    {m.note}
                                                </span>
                                            )}
                                        </td>
                                        <td className="p-2">{m.category}</td>
                                        <td className="p-2 text-right">
                                            {m.value} / {m.maxMark}
                                        </td>
                                        <td className="p-2 text-right">
                                            {Math.round(
                                                (m.value / m.maxMark) * 1000,
                                            ) / 10}
                                            %
                                        </td>
                                        <td className="p-2 text-right">
                                            {m.weight ? `${m.weight}%` : "–"}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        {total !== null && (
                            <p className="mt-1 text-sm">
                                Total so far (weighted):{" "}
                                <strong>{Math.round(total * 10) / 10}%</strong>
                                {gradeFor(total, courseBands[group[0].courseId] ?? bands) && (
                                    <>
                                        {" · "}
                                        <strong>{gradeFor(total, courseBands[group[0].courseId] ?? bands)!.grade}</strong>
                                        {gradeFor(total, courseBands[group[0].courseId] ?? bands)!.label ? ` (${gradeFor(total, courseBands[group[0].courseId] ?? bands)!.label})` : ""}
                                    </>
                                )}
                            </p>
                        )}
                    </div>
                );
            })}
        </section>
    );
}
