"use client";

import { DATE_LOCALE } from "@courselit/utils";
import { useCallback, useEffect, useState } from "react";
import { useToast } from "@courselit/components-library";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import { TOAST_TITLE_ERROR } from "@ui-config/strings";

export type Which = "access" | "acceptance" | "copy";

type Row = {
    at: string;
    userId: string;
    email: string;
    kind: string;
    item: string;
    file: string;
    ip: string;
    userAgent: string;
    termsVersion: string;
    privacyVersion: string;
    wording: string;
    name: string;
    code: string;
    orderNo: string;
    problem: string;
    times: number;
};

const KINDS: Record<string, string> = {
    "sign-in": "Signed in",
    lesson: "Opened",
    ebook: "Read the e-book",
    album: "Downloaded the album",
    download: "Downloaded",
    scorm: "Opened the package",
    tool: "Opened the tool",
    copy: "Given a personal copy",
};

const COLUMNS: Record<Which, (keyof Row)[]> = {
    access: ["at", "email", "kind", "item", "file", "ip", "userAgent"],
    acceptance: [
        "at",
        "email",
        "kind",
        "item",
        "wording",
        "termsVersion",
        "privacyVersion",
        "ip",
        "userAgent",
    ],
    copy: [
        "at",
        "email",
        "name",
        "code",
        "orderNo",
        "item",
        "file",
        "times",
        "problem",
    ],
};

const FILES: Record<Which, string> = {
    access: "access-records",
    acceptance: "terms-records",
    copy: "personal-copies",
};

export function saveFile(name: string, content: string | Uint8Array) {
    const url = URL.createObjectURL(new Blob([content as BlobPart]));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** One spreadsheet cell. A leading = + - @ is stopped from being read as a sum. */
const cell = (value: string) =>
    `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;

const QUERY = `query ($which: String, $search: String, $userId: String, $page: Int, $all: Boolean) {
    r: getRecords(which: $which, search: $search, userId: $userId, page: $page, all: $all)
}`;

/** Access records or terms acceptances, newest first; all of them, or one person's (userId). */
export default function RecordsTable({
    which,
    userId = "",
}: {
    which: Which;
    userId?: string;
}) {
    const fetch = useGraphQLFetch();
    const { toast } = useToast();
    const [search, setSearch] = useState("");
    const [asked, setAsked] = useState("");
    const [page, setPage] = useState(0);
    const [result, setResult] = useState<{
        total: number;
        pageSize: number;
        rows: Row[];
    } | null>(null);

    const load = useCallback(
        async (variables: Record<string, unknown>) => {
            try {
                const r = await fetch
                    .setPayload({ query: QUERY, variables })
                    .build()
                    .exec();
                return r?.r;
            } catch (e: any) {
                toast({
                    title: TOAST_TITLE_ERROR,
                    description: e.message,
                    variant: "destructive",
                });
            }
        },
        [fetch],
    );

    useEffect(() => {
        void load({ which, search: asked, userId, page }).then(
            (r) => r && setResult(r),
        );
    }, [load, which, asked, userId, page]);

    const download = async () => {
        const all = await load({ which, search: asked, userId, all: true });
        if (!all) return;
        const columns = COLUMNS[which];
        const lines = [
            columns.map(cell).join(","),
            ...all.rows.map((row: Row) =>
                columns.map((c) => cell(String(row[c] ?? ""))).join(","),
            ),
        ];
        saveFile(
            `${FILES[which]}.csv`,
            "﻿" + lines.join("\r\n") + "\r\n",
        );
        if (all.total > all.rows.length) {
            toast({
                title: "Only the newest are in the file",
                description: `${all.rows.length} of ${all.total}. Search to narrow it.`,
            });
        }
    };

    const last = result
        ? Math.max(0, Math.ceil(result.total / result.pageSize) - 1)
        : 0;

    return (
        <div className="space-y-2" data-testid={`records-${which}`}>
            <form
                data-no-guard
                className="flex flex-wrap items-center gap-2 text-sm"
                onSubmit={(e) => {
                    e.preventDefault();
                    setPage(0);
                    setAsked(search);
                }}
            >
                <input
                    type="search"
                    aria-label="Search the records"
                    placeholder={
                        which === "copy"
                            ? `${userId ? "" : "Email, "}product, file, order or code`
                            : userId
                              ? "Product, file or internet address"
                              : "Email, product, file or internet address"
                    }
                    className="w-full max-w-sm rounded border border-black bg-white p-1.5 text-black dark:border-white dark:bg-black dark:text-white"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />
                <button type="submit" className="underline">
                    Search
                </button>
                <button
                    type="button"
                    className="underline"
                    onClick={download}
                    disabled={!result?.total}
                >
                    Download as a spreadsheet
                </button>
                <span className="text-muted-foreground">
                    {result ? `${result.total} in all` : ""}
                </span>
            </form>
            {result && result.rows.length === 0 && (
                <p className="text-sm">No records.</p>
            )}
            {result && result.rows.length > 0 && (
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <thead>
                            <tr className="border-b">
                                <th className="py-1 pr-3">When</th>
                                {!userId && <th className="py-1 pr-3">Who</th>}
                                <th className="py-1 pr-3">What</th>
                                <th className="py-1 pr-3">
                                    {which === "acceptance" ? "Bought" : "Item"}
                                </th>
                                <th className="py-1 pr-3">
                                    {which === "copy" ? "Code" : "Address"}
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {result.rows.map((row, i) => (
                                <tr key={i} className="border-b align-top">
                                    <td className="whitespace-nowrap py-1 pr-3">
                                        {new Date(row.at).toLocaleString(
                                            DATE_LOCALE,
                                        )}
                                    </td>
                                    {!userId && (
                                        <td className="py-1 pr-3">
                                            <a
                                                className="underline"
                                                href={`/dashboard/users/${row.userId}`}
                                            >
                                                {row.email || row.userId}
                                            </a>
                                        </td>
                                    )}
                                    <td className="py-1 pr-3">
                                        {which === "copy" ? (
                                            <>
                                                {row.orderNo
                                                    ? `Bought, order ${row.orderNo}`
                                                    : "Free"}
                                                {row.kind === "text" &&
                                                    ", written page"}
                                                {row.problem && (
                                                    <span className="block font-medium text-red-700 dark:text-red-400">
                                                        Given as it is: {row.problem}
                                                    </span>
                                                )}
                                            </>
                                        ) : which === "access"
                                            ? (KINDS[row.kind] ?? row.kind)
                                            : `${
                                                  row.kind === "checkout"
                                                      ? "At checkout"
                                                      : "After signing in"
                                              } (terms ${row.termsVersion.slice(0, 12)})`}
                                    </td>
                                    <td className="py-1 pr-3">
                                        {row.item}
                                        {row.file && (
                                            <span className="block text-muted-foreground">
                                                {row.file}
                                            </span>
                                        )}
                                    </td>
                                    <td
                                        className="py-1 pr-3"
                                        title={row.userAgent}
                                    >
                                        {which === "copy" ? row.code : row.ip}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {last > 0 && (
                <div className="flex items-center gap-3 text-sm">
                    <button
                        type="button"
                        className="underline disabled:opacity-40"
                        disabled={page === 0}
                        onClick={() => setPage(page - 1)}
                    >
                        Newer
                    </button>
                    <span>
                        Page {page + 1} of {last + 1}
                    </span>
                    <button
                        type="button"
                        className="underline disabled:opacity-40"
                        disabled={page >= last}
                        onClick={() => setPage(page + 1)}
                    >
                        Older
                    </button>
                </div>
            )}
        </div>
    );
}
