"use client";

import { useContext, useEffect, useState } from "react";
import { FetchBuilder } from "@courselit/utils";
import { AddressContext } from "@components/contexts";

interface Row {
    userId: string;
    name: string;
    email: string;
    attempts: number;
    bestScore: number;
    latestScore: number;
    pass: boolean;
    lastAt: string;
}

const percent = (score: number) => `${Math.round(score * 10) / 10}%`;
const cell = (value: unknown) => `"${String(value).replace(/"/g, '""')}"`;

/** Who has tried this quiz, and how they went. */
export default function QuizResults({
    lessonId,
    title,
}: {
    lessonId: string;
    title: string;
}) {
    const address = useContext(AddressContext);
    const [rows, setRows] = useState<Row[] | null>(null);

    useEffect(() => {
        new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload({
                query: `query ($id: String!) { r: getQuizResults(lessonId: $id) { userId name email attempts bestScore latestScore pass lastAt } }`,
                variables: { id: lessonId },
            })
            .setIsGraphQLEndpoint(true)
            .build()
            .exec()
            .then((response: any) => setRows(response.r ?? []))
            .catch(() => setRows(null));
    }, [address.backend, lessonId]);

    if (!rows) return null;

    const download = () => {
        const csv = [
            [
                "Name",
                "Email",
                "Attempts",
                "Best score",
                "Latest score",
                "Passed",
                "Last attempt",
            ],
            ...rows.map((r) => [
                // A leading = + - @ would be read as a formula by a spreadsheet.
                /^[=+\-@]/.test(r.name) ? `'${r.name}` : r.name,
                r.email,
                r.attempts,
                percent(r.bestScore),
                percent(r.latestScore),
                r.pass ? "yes" : "no",
                r.lastAt,
            ]),
        ]
            .map((line) => line.map(cell).join(","))
            .join("\r\n");
        const link = document.createElement("a");
        link.href = URL.createObjectURL(
            new Blob(["﻿" + csv], { type: "text/csv" }),
        );
        link.download = `${title.replace(/[^\w -]+/g, "").trim() || "quiz"} results.csv`;
        link.click();
        URL.revokeObjectURL(link.href);
    };

    return (
        <section className="mt-8 space-y-3" data-testid="quiz-results">
            <div className="flex items-center justify-between gap-4">
                <h2 className="text-lg font-semibold">Results</h2>
                {rows.length > 0 && (
                    <button
                        type="button"
                        onClick={download}
                        className="rounded-md border border-black bg-white px-3 py-1.5 text-sm text-black hover:bg-neutral-200"
                    >
                        Download CSV
                    </button>
                )}
            </div>
            {rows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                    Nobody has tried this quiz yet.
                </p>
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b text-left">
                                <th className="py-1.5 pr-3">Student</th>
                                <th className="py-1.5 pr-3">Attempts</th>
                                <th className="py-1.5 pr-3">Best</th>
                                <th className="py-1.5 pr-3">Latest</th>
                                <th className="py-1.5">Passed</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr key={r.userId} className="border-b">
                                    <td className="py-1.5 pr-3">
                                        {r.name || r.email}
                                        {r.name && (
                                            <span className="block text-xs text-muted-foreground">
                                                {r.email}
                                            </span>
                                        )}
                                    </td>
                                    <td className="py-1.5 pr-3">
                                        {r.attempts}
                                    </td>
                                    <td className="py-1.5 pr-3">
                                        {percent(r.bestScore)}
                                    </td>
                                    <td className="py-1.5 pr-3">
                                        {percent(r.latestScore)}
                                    </td>
                                    <td className="py-1.5">
                                        {r.pass ? "Yes" : "Not yet"}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}
