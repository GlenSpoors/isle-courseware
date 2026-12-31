"use client";

import { DATE_LOCALE } from "@courselit/utils";
import { useCallback, useEffect, useState } from "react";
import DashboardContent from "@components/admin/dashboard-content";
import RecordsTable, {
    saveFile,
    type Which,
} from "@components/admin/records/records-table";
import FindCopy from "@components/admin/records/find-copy";
import { Button } from "@/components/ui/button";
import { useToast } from "@courselit/components-library";
import { UIConstants } from "@courselit/common-models";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import { TOAST_TITLE_ERROR } from "@ui-config/strings";

const { permissions } = UIConstants;

type Page = {
    askTerms: boolean;
    tickWording: string;
    usualWording: string;
    canFinish: boolean;
    recordAccess: boolean;
    keepMonths: number;
    markCopies: boolean;
    terms: { versionId: string; unfinished: boolean } | null;
    privacy: { versionId: string; unfinished: boolean } | null;
    versions: {
        kind: string;
        versionId: string;
        firstSeenAt: string;
        people: number | null;
    }[];
    sealedDays: number;
    unstamped: number;
    days: {
        day: string;
        access: number;
        acceptance: number;
        stampedBy: string;
        accessDeleted: boolean;
    }[];
};

type Check = {
    days: number;
    records: number;
    unstamped: number;
    problems: string[];
};

const PAGE_FIELDS = "getProtectionPage";
const inputClass =
    "rounded border border-black bg-white p-1.5 text-black dark:border-white dark:bg-black dark:text-white";

/** Terms acceptance, access records and personal copies: what is switched on, looking through it, and the proof. */
export default function RecordsPage() {
    const fetch = useGraphQLFetch();
    const { toast } = useToast();
    const [data, setData] = useState<Page | null>(null);
    const [form, setForm] = useState({
        askTerms: false,
        tickWording: "",
        recordAccess: false,
        keepMonths: 0,
        markCopies: false,
    });
    const [which, setWhich] = useState<Which>("access");
    const [check, setCheck] = useState<Check | null>(null);
    const [words, setWords] = useState<{ id: string; text: string } | null>(
        null,
    );
    const [busy, setBusy] = useState("");

    const ask = useCallback(
        async (query: string, variables?: Record<string, unknown>) => {
            try {
                return await fetch
                    .setPayload({ query, variables })
                    .build()
                    .exec();
            } catch (e: any) {
                toast({
                    title: TOAST_TITLE_ERROR,
                    description: e.message,
                    variant: "destructive",
                });
                return null;
            }
        },
        [fetch],
    );

    const load = useCallback(async () => {
        const r = await ask(`query { p: ${PAGE_FIELDS} }`);
        if (!r?.p) return;
        setData(r.p);
        setForm({
            askTerms: r.p.askTerms,
            tickWording: r.p.tickWording,
            recordAccess: r.p.recordAccess,
            keepMonths: r.p.keepMonths,
            markCopies: r.p.markCopies,
        });
    }, [ask]);

    useEffect(() => {
        void load();
    }, [load]);

    const save = async () => {
        setBusy("save");
        const r = await ask(
            `mutation ($askTerms: Boolean, $tickWording: String, $recordAccess: Boolean, $keepMonths: Int, $markCopies: Boolean) {
                s: saveProtection(askTerms: $askTerms, tickWording: $tickWording, recordAccess: $recordAccess, keepMonths: $keepMonths, markCopies: $markCopies)
            }`,
            form,
        );
        if (r?.s) {
            toast({ title: "Saved" });
            await load();
        }
        setBusy("");
    };

    const verify = async () => {
        setBusy("check");
        setCheck(null);
        const r = await ask(`query { c: checkRecords }`);
        if (r?.c) setCheck(r.c);
        setBusy("");
    };

    const showWords = async (versionId: string) => {
        if (words?.id === versionId) return setWords(null);
        const r = await ask(
            `query ($versionId: String) { t: getTermsText(versionId: $versionId) }`,
            { versionId },
        );
        if (r?.t) setWords({ id: versionId, text: r.t.text });
    };

    const proof = async (day: string) => {
        const r = await ask(
            `query ($day: String) { d: getDayProof(day: $day) }`,
            { day },
        );
        if (!r?.d) return;
        const d = r.d;
        // The seal's SHA-256 is what was time-stamped; it names the fingerprints of the two lists.
        saveFile(`records-${day}-seal.txt`, d.seal);
        if (d.access) saveFile(`records-${day}-access.txt`, d.access);
        saveFile(`records-${day}-acceptance.txt`, d.acceptance);
        if (d.timestamp) {
            saveFile(
                `records-${day}.tsr`,
                Uint8Array.from(atob(d.timestamp), (c) => c.charCodeAt(0)),
            );
        }
    };

    const unfinished = [
        data?.terms?.unfinished ? "Terms" : "",
        data?.privacy?.unfinished ? "Privacy" : "",
    ].filter(Boolean);

    return (
        <DashboardContent
            breadcrumbs={[{ label: "Records", href: "#" }]}
            permissions={[permissions.manageSettings]}
        >
            <div className="space-y-8" data-testid="records">
                <h1 className="text-3xl font-semibold">Records</h1>
                {/* A form, so the page's green Save bar saves it and leaving without saving asks first. */}
                {data && (
                    <form
                        className="max-w-2xl space-y-3"
                        onSubmit={(e) => {
                            e.preventDefault();
                            void save();
                        }}
                    >
                        <label className="flex items-start gap-2">
                            <input
                                type="checkbox"
                                className="mt-1 h-4 w-4 accent-black dark:accent-white"
                                checked={form.askTerms}
                                disabled={!data.terms && !form.askTerms}
                                onChange={(e) =>
                                    setForm({
                                        ...form,
                                        askTerms: e.target.checked,
                                    })
                                }
                            />
                            <span>
                                <strong>Ask people to accept the terms</strong>
                                <br />
                                <span className="text-sm text-muted-foreground">
                                    A tick box at every checkout, and once after
                                    signing in. Changing the words of the{" "}
                                    <a className="underline" href="/p/terms">
                                        Terms page
                                    </a>{" "}
                                    asks everyone again.
                                </span>
                            </span>
                        </label>
                        {!data.terms && (
                            <p className="text-sm font-medium">
                                There is no published Terms page with words on
                                it, so nothing can be asked.
                            </p>
                        )}
                        {unfinished.length > 0 && (
                            <p className="text-sm font-medium" role="status">
                                The {unfinished.join(" and ")} page
                                {unfinished.length > 1 ? "s still have" : " still has"}{" "}
                                wording in [square brackets] to fill in.
                            </p>
                        )}
                        <label className="flex flex-col gap-1 text-sm">
                            Words beside the tick box
                            <input
                                className={inputClass}
                                maxLength={500}
                                value={form.tickWording}
                                onChange={(e) =>
                                    setForm({
                                        ...form,
                                        tickWording: e.target.value,
                                    })
                                }
                                placeholder={data.usualWording}
                            />
                        </label>
                        <label className="flex items-start gap-2">
                            <input
                                type="checkbox"
                                className="mt-1 h-4 w-4 accent-black dark:accent-white"
                                checked={form.recordAccess}
                                onChange={(e) =>
                                    setForm({
                                        ...form,
                                        recordAccess: e.target.checked,
                                    })
                                }
                            />
                            <span>
                                <strong>Record who opens paid content</strong>
                                <br />
                                <span className="text-sm text-muted-foreground">
                                    Sign-ins, and each item or file handed to a
                                    signed-in person: account, time, internet
                                    address and browser. No cookie is added. Say
                                    so on the Privacy page.
                                </span>
                            </span>
                        </label>
                        <label className="block text-sm leading-9">
                            Delete access records after{" "}
                            <input
                                type="number"
                                min={0}
                                max={1200}
                                className={`${inputClass} mx-1 w-24`}
                                value={form.keepMonths}
                                onChange={(e) =>
                                    setForm({
                                        ...form,
                                        keepMonths: Math.max(
                                            0,
                                            Math.floor(Number(e.target.value) || 0),
                                        ),
                                    })
                                }
                            />{" "}
                            months (0 keeps them all). Terms acceptances are
                            always kept.
                        </label>
                        {(data?.canFinish || data?.markCopies) && (
                        <label className="flex items-start gap-2">
                            <input
                                type="checkbox"
                                className="mt-1 h-4 w-4 accent-black dark:accent-white"
                                checked={form.markCopies}
                                onChange={(e) =>
                                    setForm({
                                        ...form,
                                        markCopies: e.target.checked,
                                    })
                                }
                            />
                            <span>
                                <strong>Give each person their own copy</strong>
                                <br />
                                <span className="text-sm text-muted-foreground">
                                    PDFs, e-books, pictures, sound, video and
                                    written pages are made into each
                                    person&apos;s own copy by the separate
                                    program set up for this site, so that a copy
                                    can be led back to their account. The people
                                    who manage a product get everything as it
                                    is. While that program does not answer,
                                    people are asked to try again later. Say so
                                    on the Terms and Privacy pages first.
                                    {!data?.canFinish && (
                                        <strong> No such program is set up now, so nothing can be handed out: set FINISH_PROGRAM or untick this.</strong>
                                    )}
                                </span>
                            </span>
                        </label>
                        )}
                        <Button type="submit" disabled={busy === "save"}>
                            Save
                        </Button>
                    </form>
                )}

                <section className="space-y-3">
                    <div className="flex flex-wrap gap-2">
                        {(
                            [
                                ["access", "Opened and signed in"],
                                ["acceptance", "Terms accepted"],
                                ["copy", "Personal copies"],
                            ] as const
                        ).map(([key, label]) => (
                            <button
                                key={key}
                                type="button"
                                aria-pressed={which === key}
                                className={`rounded border border-black px-3 py-1.5 text-sm font-medium dark:border-white ${
                                    which === key
                                        ? "bg-black text-white dark:bg-white dark:text-black"
                                        : "bg-white text-black dark:bg-black dark:text-white"
                                }`}
                                onClick={() => setWhich(key)}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                    <RecordsTable key={which} which={which} />
                </section>

                {data?.canFinish && <FindCopy />}

                {data && (
                    <section className="space-y-3">
                        <h2 className="text-xl font-semibold">
                            Proof they are unchanged
                        </h2>
                        <p className="max-w-2xl text-sm text-muted-foreground">
                            Each finished day is sealed with a fingerprint chained
                            to the day before, and the fingerprint (nothing else)
                            is time-stamped by an independent service.{" "}
                            {data.sealedDays} day
                            {data.sealedDays === 1 ? "" : "s"} sealed
                            {data.unstamped
                                ? `, ${data.unstamped} still waiting for a time stamp`
                                : ""}
                            .
                        </p>
                        <Button disabled={busy === "check"} onClick={verify}>
                            {busy === "check" ? "Checking..." : "Check the records"}
                        </Button>
                        {check && (
                            <div role="status" data-testid="records-check">
                                {check.problems.length === 0 ? (
                                    <p className="font-medium">
                                        {check.days === 0
                                            ? "No day has been sealed yet."
                                            : check.days === 1
                                              ? `The one sealed day matches (${check.records} records).`
                                              : `All ${check.days} sealed days match (${check.records} records).`}
                                    </p>
                                ) : (
                                    <ul className="list-disc pl-5 font-medium text-red-700 dark:text-red-400">
                                        {check.problems.map((p) => (
                                            <li key={p}>{p}</li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        )}
                        {data.days.length > 0 && (
                            <ul className="max-w-2xl divide-y border-y text-sm">
                                {data.days.map((d) => (
                                    <li
                                        key={d.day}
                                        className="flex flex-wrap items-center justify-between gap-2 py-1.5"
                                    >
                                        <span>
                                            <strong>{d.day}</strong> (UTC):{" "}
                                            {d.accessDeleted
                                                ? "access records deleted"
                                                : `${d.access} opened`}
                                            , {d.acceptance} accepted
                                            {d.stampedBy
                                                ? ", time-stamped"
                                                : ", not time-stamped yet"}
                                        </span>
                                        <button
                                            type="button"
                                            className="underline"
                                            onClick={() => proof(d.day)}
                                        >
                                            Download proof
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                )}

                {data && data.versions.length > 0 && (
                    <section className="space-y-2">
                        <h2 className="text-xl font-semibold">
                            Every wording kept
                        </h2>
                        <ul className="max-w-2xl divide-y border-y text-sm">
                            {data.versions.map((v) => {
                                const current =
                                    (v.kind === "terms"
                                        ? data.terms
                                        : data.privacy
                                    )?.versionId === v.versionId;
                                return (
                                    <li key={v.kind + v.versionId} className="py-1.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span>
                                                <strong>
                                                    {v.kind === "terms"
                                                        ? "Terms"
                                                        : "Privacy"}
                                                </strong>{" "}
                                                {v.versionId.slice(0, 12)}, first
                                                seen{" "}
                                                {new Date(
                                                    v.firstSeenAt,
                                                ).toLocaleString(DATE_LOCALE)}
                                                {current ? " (now)" : ""}
                                                {v.people !== null
                                                    ? `, accepted by ${v.people}`
                                                    : ""}
                                            </span>
                                            <button
                                                type="button"
                                                className="underline"
                                                onClick={() =>
                                                    showWords(v.versionId)
                                                }
                                            >
                                                {words?.id === v.versionId
                                                    ? "Hide"
                                                    : "Show the words"}
                                            </button>
                                        </div>
                                        {words?.id === v.versionId && (
                                            <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap rounded border p-3 font-sans">
                                                {words.text}
                                            </pre>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                )}
            </div>
        </DashboardContent>
    );
}
