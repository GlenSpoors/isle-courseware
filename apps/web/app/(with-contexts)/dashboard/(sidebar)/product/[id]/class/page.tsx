"use client";

import { useCallback, useContext, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import DashboardContent from "@components/admin/dashboard-content";
import useProduct from "@/hooks/use-product";
import { AddressContext, ProfileContext } from "@components/contexts";
import { truncate } from "@ui-lib/utils";
import type { Media, Profile } from "@courselit/common-models";
import { MediaSelector, useToast } from "@courselit/components-library";
import { MIMETYPE_IMAGE } from "@ui-config/constants";
import { DATE_LOCALE, FetchBuilder } from "@courselit/utils";
import {
    MANAGE_COURSES_PAGE_HEADING,
    TOAST_TITLE_ERROR,
} from "@ui-config/strings";

const STATUS_ORDER = ["", "present", "late", "excused", "absent"] as const;
const SHORT: Record<string, string> = {
    "": "–",
    present: "P",
    late: "L",
    excused: "E",
    absent: "A",
};
const LABEL: Record<string, string> = {
    "": "Not marked",
    present: "Present",
    late: "Late",
    excused: "Excused",
    absent: "Absent",
};
const COLOUR: Record<string, string> = {
    "": "bg-white text-neutral-400",
    present: "bg-black text-white",
    late: "bg-neutral-500 text-white",
    excused: "bg-neutral-200 text-black",
    absent: "bg-white text-black line-through",
};

interface Enrolment {
    status: string;
    enrolledAt: string;
    dateSource: string;
    source: string;
    startDate: string;
    endDate: string;
    statusDate: string;
    reason: string;
    notes: string;
    history: { at: string; byName: string; change: string }[];
}
const ENROL_STATUSES = [
    "enrolled",
    "deferred",
    "suspended",
    "withdrawn",
    "completed",
];

interface Student {
    userId: string;
    name: string;
    email: string;
    picture: string;
    studentNumber: string;
    phone: string;
    notes: string;
    hasStaffPhoto: boolean;
    enrolment: Enrolment | null;
    attendance: Record<string, string>;
}
interface Session {
    sessionId: string;
    title: string;
    date: string;
}

/** Share of marked sessions attended (present or late); excused ones don't count. */
function attendancePercent(student: Student, sessions: Session[]) {
    let counted = 0;
    let attended = 0;
    for (const session of sessions) {
        const status = student.attendance[session.sessionId];
        if (!status || status === "excused") continue;
        counted++;
        if (status === "present" || status === "late") attended++;
    }
    return counted ? Math.round((attended / counted) * 100) : null;
}

const csvCell = (value: string) =>
    `"${String(value ?? "").replace(/"/g, '""')}"`;

const smallButton =
    "rounded-md border border-black bg-white px-2 py-1 text-xs text-black hover:bg-neutral-200";

/**
 * The class page: the students of a course with picture, name and id number, and a grid to
 * mark attendance for each meeting.
 */
export default function ClassPage() {
    const params = useParams();
    const productId = params.id as string;
    const address = useContext(AddressContext);
    const { product } = useProduct(productId);
    const { toast } = useToast();
    const [students, setStudents] = useState<Student[]>([]);
    const [sessions, setSessions] = useState<Session[]>([]);
    const [loaded, setLoaded] = useState(false);
    const [open, setOpen] = useState<string | null>(null);
    const [newTitle, setNewTitle] = useState("");
    const [newDate, setNewDate] = useState("");
    // Whether students can see their own attendance (on by default).
    const [attendanceVisible, setAttendanceVisible] = useState(true);

    const graph = useCallback(
        (payload: any) =>
            new FetchBuilder()
                .setUrl(`${address.backend}/api/graph`)
                .setPayload(payload)
                .setIsGraphQLEndpoint(true)
                .build()
                .exec(),
        [address.backend],
    );

    const fail = useCallback(
        (err: any) =>
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            }),
        [toast],
    );

    const load = useCallback(async () => {
        try {
            const response = await graph({
                query: `query ($c: String!) { r: getClassRoster(courseId: $c) }`,
                variables: { c: productId },
            });
            setStudents(response.r?.students ?? []);
            setSessions(response.r?.sessions ?? []);
            setAttendanceVisible(response.r?.attendanceVisible !== false);
        } catch (err: any) {
            fail(err);
        } finally {
            setLoaded(true);
        }
    }, [graph, productId, fail]);

    useEffect(() => {
        void load();
    }, [load]);

    const mark = async (
        sessionId: string,
        entries: { userId: string; status: string }[],
    ) => {
        // Show the change at once, then save it.
        setStudents((list) =>
            list.map((s) => {
                const entry = entries.find((e) => e.userId === s.userId);
                if (!entry) return s;
                const attendance = { ...s.attendance };
                if (entry.status) attendance[sessionId] = entry.status;
                else delete attendance[sessionId];
                return { ...s, attendance };
            }),
        );
        try {
            await graph({
                query: `mutation ($c: String!, $s: String!, $e: String!) { ok: markAttendance(courseId: $c, sessionId: $s, entries: $e) }`,
                variables: {
                    c: productId,
                    s: sessionId,
                    e: JSON.stringify(entries),
                },
            });
        } catch (err: any) {
            fail(err);
            await load();
        }
    };

    const cycle = (student: Student, sessionId: string) => {
        const current = student.attendance[sessionId] ?? "";
        const next =
            STATUS_ORDER[
                (STATUS_ORDER.indexOf(current as any) + 1) % STATUS_ORDER.length
            ];
        void mark(sessionId, [{ userId: student.userId, status: next }]);
    };

    const markAll = (sessionId: string, status: string) =>
        mark(
            sessionId,
            students.map((s) => ({ userId: s.userId, status })),
        );

    const addSession = async () => {
        if (!newTitle.trim()) return;
        try {
            await graph({
                query: `mutation ($c: String!, $t: String!, $d: String) { s: addAttendanceSession(courseId: $c, title: $t, date: $d) }`,
                variables: {
                    c: productId,
                    t: newTitle,
                    d: newDate || null,
                },
            });
            setNewTitle("");
            setNewDate("");
            await load();
        } catch (err: any) {
            fail(err);
        }
    };

    const removeSession = async (session: Session) => {
        if (
            !window.confirm(
                `Delete "${session.title}" and all attendance marked for it?`,
            )
        ) {
            return;
        }
        try {
            await graph({
                query: `mutation ($c: String!, $s: String!) { ok: deleteAttendanceSession(courseId: $c, sessionId: $s) }`,
                variables: { c: productId, s: session.sessionId },
            });
            await load();
        } catch (err: any) {
            fail(err);
        }
    };

    const saveRecord = async (student: Student, fields: Partial<Student>) => {
        try {
            const response = await graph({
                query: `mutation ($c: String!, $u: String!, $n: String, $p: String, $t: String) { r: saveStudentRecord(courseId: $c, userId: $u, studentNumber: $n, phone: $p, notes: $t) }`,
                variables: {
                    c: productId,
                    u: student.userId,
                    n: fields.studentNumber ?? null,
                    p: fields.phone ?? null,
                    t: fields.notes ?? null,
                },
            });
            setStudents((list) =>
                list.map((s) =>
                    s.userId === student.userId ? { ...s, ...response.r } : s,
                ),
            );
            toast({ title: "Saved" });
        } catch (err: any) {
            fail(err);
        }
    };

    const saveEnrolment = async (
        student: Student,
        fields: Record<string, string>,
    ) => {
        try {
            const response = await graph({
                query: `mutation ($c: String!, $u: String!, $st: String, $en: String, $sd: String, $ed: String, $xd: String, $r: String, $n: String) { r: saveEnrolment(courseId: $c, userId: $u, status: $st, enrolledAt: $en, startDate: $sd, endDate: $ed, statusDate: $xd, reason: $r, notes: $n) }`,
                variables: {
                    c: productId,
                    u: student.userId,
                    st: fields.status ?? null,
                    en: fields.enrolledAt || null,
                    sd: fields.startDate ?? null,
                    ed: fields.endDate ?? null,
                    xd: fields.statusDate ?? null,
                    r: fields.reason ?? null,
                    n: fields.notes ?? null,
                },
            });
            setStudents((list) =>
                list.map((s) =>
                    s.userId === student.userId
                        ? { ...s, enrolment: response.r }
                        : s,
                ),
            );
            toast({ title: "Enrolment saved" });
        } catch (err: any) {
            fail(err);
        }
    };

    const setPhoto = async (student: Student, media?: Media) => {
        try {
            const response = await graph({
                query: `mutation ($c: String!, $u: String!, $m: String) { r: setStudentPhoto(courseId: $c, userId: $u, media: $m) }`,
                variables: {
                    c: productId,
                    u: student.userId,
                    m: media ? JSON.stringify(media) : null,
                },
            });
            setStudents((list) =>
                list.map((s) =>
                    s.userId === student.userId ? { ...s, ...response.r } : s,
                ),
            );
        } catch (err: any) {
            fail(err);
        }
    };

    const exportCsv = () => {
        const header = [
            "Student number",
            "Name",
            "Email",
            "Phone",
            "Enrolment status",
            "Enrolled on",
            "Enrolment date source",
            "Start date",
            "End date",
            ...sessions.map((s) =>
                s.date ? `${s.title} (${s.date})` : s.title,
            ),
            "Attendance %",
        ];
        const rows = students.map((s) => {
            const percent = attendancePercent(s, sessions);
            return [
                s.studentNumber,
                s.name,
                s.email,
                s.phone,
                s.enrolment?.status ?? "",
                s.enrolment?.enrolledAt ?? "",
                s.enrolment?.dateSource ?? "",
                s.enrolment?.startDate ?? "",
                s.enrolment?.endDate ?? "",
                ...sessions.map((x) => LABEL[s.attendance[x.sessionId] ?? ""]),
                percent === null ? "" : String(percent),
            ];
        });
        const csv = [header, ...rows]
            .map((row) => row.map(csvCell).join(","))
            .join("\r\n");
        const url = URL.createObjectURL(
            new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = `class-${(product?.slug || productId).toString()}.csv`;
        link.click();
        URL.revokeObjectURL(url);
    };

    return (
        <DashboardContent
            breadcrumbs={[
                {
                    label: MANAGE_COURSES_PAGE_HEADING,
                    href: "/dashboard/products",
                },
                {
                    label: product
                        ? truncate(product.title || "", 20) || "..."
                        : "...",
                    href: `/dashboard/product/${productId}`,
                },
                { label: "Class", href: "#" },
            ]}
        >
            <p className="text-sm text-muted-foreground">{product?.title}</p>
            <h1 className="mb-4 text-4xl font-semibold tracking-tight">
                Class
            </h1>

            <label
                className="mb-3 flex items-center gap-2 text-sm"
                data-testid="attendance-visible"
            >
                <input
                    type="checkbox"
                    checked={attendanceVisible}
                    onChange={async (e) => {
                        const next = e.target.checked;
                        setAttendanceVisible(next);
                        try {
                            await graph({
                                query: `mutation ($c: String!, $v: Boolean!) { r: setAttendanceVisible(courseId: $c, visible: $v) }`,
                                variables: { c: productId, v: next },
                            });
                        } catch (err: any) {
                            setAttendanceVisible(!next);
                            fail(err);
                        }
                    }}
                />
                Students can see their own attendance (Marks page). This saves
                straight away.
            </label>

            <div className="mb-4 flex flex-wrap items-end gap-2">
                <input
                    className="rounded-md border border-black px-2 py-1 text-sm"
                    placeholder="New meeting, e.g. Week 1"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && void addSession()}
                    aria-label="Meeting name"
                />
                <input
                    type="date"
                    className="rounded-md border border-black px-2 py-1 text-sm"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    aria-label="Meeting date"
                />
                <button
                    type="button"
                    className={smallButton}
                    onClick={addSession}
                >
                    Add meeting
                </button>
                <button
                    type="button"
                    className={`${smallButton} ml-auto`}
                    onClick={exportCsv}
                    disabled={!students.length}
                >
                    Export CSV
                </button>
            </div>
            <p className="mb-4 text-xs text-muted-foreground">
                Click a box to step through Present (P), Late (L), Excused (E),
                Absent (A) and not marked. Attendance % counts present and late
                over marked meetings; excused ones are left out.
            </p>

            {loaded && students.length === 0 && (
                <p className="text-sm text-muted-foreground">
                    No one is enrolled in this course yet.
                </p>
            )}

            {students.length > 0 && (
                <div className="overflow-x-auto" data-testid="class-roster">
                    <table className="w-full border-collapse text-sm">
                        <thead>
                            <tr className="border-b border-black text-left">
                                <th className="p-2">Student</th>
                                <th className="p-2">ID</th>
                                {sessions.map((session) => (
                                    <th
                                        key={session.sessionId}
                                        className="p-2 text-center align-bottom font-normal"
                                    >
                                        <div className="font-semibold">
                                            {session.title}
                                        </div>
                                        <div className="text-xs text-muted-foreground">
                                            {session.date}
                                        </div>
                                        <div className="mt-1 flex justify-center gap-1">
                                            <button
                                                type="button"
                                                className={smallButton}
                                                title="Mark everyone present"
                                                onClick={() =>
                                                    void markAll(
                                                        session.sessionId,
                                                        "present",
                                                    )
                                                }
                                            >
                                                All P
                                            </button>
                                            <button
                                                type="button"
                                                className={smallButton}
                                                title="Delete this meeting"
                                                onClick={() =>
                                                    void removeSession(session)
                                                }
                                            >
                                                ×
                                            </button>
                                        </div>
                                    </th>
                                ))}
                                <th className="p-2 text-right">%</th>
                            </tr>
                        </thead>
                        <tbody>
                            {students.map((student) => {
                                const percent = attendancePercent(
                                    student,
                                    sessions,
                                );
                                return (
                                    <StudentRows
                                        key={student.userId}
                                        student={student}
                                        sessions={sessions}
                                        percent={percent}
                                        isOpen={open === student.userId}
                                        toggle={() =>
                                            setOpen(
                                                open === student.userId
                                                    ? null
                                                    : student.userId,
                                            )
                                        }
                                        cycle={cycle}
                                        save={saveRecord}
                                        saveEnrolment={saveEnrolment}
                                        setPhoto={setPhoto}
                                    />
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </DashboardContent>
    );
}

function StudentRows({
    student,
    sessions,
    percent,
    isOpen,
    toggle,
    cycle,
    save,
    saveEnrolment,
    setPhoto,
}: {
    student: Student;
    sessions: Session[];
    percent: number | null;
    isOpen: boolean;
    toggle: () => void;
    cycle: (student: Student, sessionId: string) => void;
    save: (student: Student, fields: Partial<Student>) => Promise<void>;
    saveEnrolment: (
        student: Student,
        fields: Record<string, string>,
    ) => Promise<void>;
    setPhoto: (student: Student, media?: Media) => Promise<void>;
}) {
    const address = useContext(AddressContext);
    const { profile } = useContext(ProfileContext);
    const e = student.enrolment;
    const [status, setStatus] = useState(e?.status ?? "enrolled");
    const [enrolledAt, setEnrolledAt] = useState(e?.enrolledAt ?? "");
    const [startDate, setStartDate] = useState(e?.startDate ?? "");
    const [endDate, setEndDate] = useState(e?.endDate ?? "");
    const [statusDate, setStatusDate] = useState(e?.statusDate ?? "");
    const [reason, setReason] = useState(e?.reason ?? "");
    const [enrolNotes, setEnrolNotes] = useState(e?.notes ?? "");
    const [number, setNumber] = useState(student.studentNumber);
    const [phone, setPhone] = useState(student.phone);
    const [notes, setNotes] = useState(student.notes);
    const display = student.name || student.email.split("@")[0];

    return (
        <>
            <tr className="border-b border-neutral-300">
                <td className="p-2">
                    <button
                        type="button"
                        onClick={toggle}
                        className="flex items-center gap-2 text-left"
                        aria-expanded={isOpen}
                    >
                        {student.picture ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                                src={student.picture}
                                alt=""
                                className="h-9 w-9 rounded-full border border-black object-cover"
                            />
                        ) : (
                            <span className="flex h-9 w-9 items-center justify-center rounded-full border border-black text-sm">
                                {display.slice(0, 1).toUpperCase()}
                            </span>
                        )}
                        <span>
                            <span className="block font-medium underline">
                                {display}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                                {student.email}
                                {student.enrolment &&
                                    student.enrolment.status !== "enrolled" &&
                                    ` · ${student.enrolment.status}`}
                            </span>
                        </span>
                    </button>
                </td>
                <td className="p-2 font-mono text-xs">
                    {student.studentNumber}
                </td>
                {sessions.map((session) => {
                    const status = student.attendance[session.sessionId] ?? "";
                    return (
                        <td key={session.sessionId} className="p-2 text-center">
                            <button
                                type="button"
                                onClick={() =>
                                    cycle(student, session.sessionId)
                                }
                                title={LABEL[status]}
                                aria-label={`${display}, ${session.title}: ${LABEL[status]}`}
                                className={`h-8 w-8 rounded-md border border-black text-sm ${COLOUR[status]}`}
                            >
                                {SHORT[status]}
                            </button>
                        </td>
                    );
                })}
                <td className="p-2 text-right">
                    {percent === null ? "–" : `${percent}%`}
                </td>
            </tr>
            {isOpen && (
                <tr className="border-b border-neutral-300 bg-neutral-50">
                    <td colSpan={sessions.length + 3} className="p-3">
                        <div className="mb-4 max-w-2xl">
                            <p className="mb-1 text-xs font-semibold">
                                Picture
                            </p>
                            <p className="mb-2 text-xs text-muted-foreground">
                                {student.hasStaffPhoto
                                    ? "A picture set by staff is shown here."
                                    : "Shows the picture from the student's own account unless you set one here. Students can change their own under Profile."}
                            </p>
                            <MediaSelector
                                library
                                title=""
                                profile={profile as Profile}
                                address={address}
                                src={student.picture}
                                srcTitle=""
                                onSelection={(media?: Media) => {
                                    if (media) void setPhoto(student, media);
                                }}
                                onRemove={() => void setPhoto(student)}
                                access="public"
                                strings={{}}
                                type="user"
                                hidePreview={false}
                                mimeTypesToShow={MIMETYPE_IMAGE}
                            />
                        </div>
                        <div className="grid max-w-2xl gap-3 sm:grid-cols-2">
                            <label className="text-xs">
                                Student number
                                <input
                                    className="mt-1 block w-full rounded-md border border-black px-2 py-1 text-sm"
                                    value={number}
                                    onChange={(e) => setNumber(e.target.value)}
                                />
                            </label>
                            <label className="text-xs">
                                Phone
                                <input
                                    className="mt-1 block w-full rounded-md border border-black px-2 py-1 text-sm"
                                    value={phone}
                                    onChange={(e) => setPhone(e.target.value)}
                                />
                            </label>
                            <label className="text-xs sm:col-span-2">
                                Private notes (staff only)
                                <textarea
                                    className="mt-1 block w-full rounded-md border border-black px-2 py-1 text-sm"
                                    rows={3}
                                    value={notes}
                                    onChange={(e) => setNotes(e.target.value)}
                                />
                            </label>
                        </div>
                        <button
                            type="button"
                            className={`${smallButton} mt-3`}
                            onClick={() =>
                                void save(student, {
                                    studentNumber: number,
                                    phone,
                                    notes,
                                })
                            }
                        >
                            Save details
                        </button>

                        <h3 className="mt-6 text-sm font-semibold">
                            Enrolment record
                        </h3>
                        <p className="mb-2 text-xs text-muted-foreground">
                            {e
                                ? `Enrolled ${e.enrolledAt} (date from: ${e.dateSource}; how: ${e.source}). Every change below is kept in the history.`
                                : "No enrolment record."}
                        </p>
                        <div className="grid max-w-2xl gap-3 sm:grid-cols-2">
                            <label className="text-xs">
                                Status
                                <select
                                    className="mt-1 block w-full rounded-md border border-black px-2 py-1 text-sm"
                                    value={status}
                                    onChange={(ev) =>
                                        setStatus(ev.target.value)
                                    }
                                >
                                    {ENROL_STATUSES.map((value) => (
                                        <option key={value} value={value}>
                                            {value}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className="text-xs">
                                Status effective from
                                <input
                                    type="date"
                                    className="mt-1 block w-full rounded-md border border-black px-2 py-1 text-sm"
                                    value={statusDate}
                                    onChange={(ev) =>
                                        setStatusDate(ev.target.value)
                                    }
                                />
                            </label>
                            <label className="text-xs">
                                Enrolled on
                                <input
                                    type="date"
                                    className="mt-1 block w-full rounded-md border border-black px-2 py-1 text-sm"
                                    value={enrolledAt}
                                    onChange={(ev) =>
                                        setEnrolledAt(ev.target.value)
                                    }
                                />
                            </label>
                            <label className="text-xs">
                                Course start
                                <input
                                    type="date"
                                    className="mt-1 block w-full rounded-md border border-black px-2 py-1 text-sm"
                                    value={startDate}
                                    onChange={(ev) =>
                                        setStartDate(ev.target.value)
                                    }
                                />
                            </label>
                            <label className="text-xs">
                                Course end
                                <input
                                    type="date"
                                    className="mt-1 block w-full rounded-md border border-black px-2 py-1 text-sm"
                                    value={endDate}
                                    onChange={(ev) =>
                                        setEndDate(ev.target.value)
                                    }
                                />
                            </label>
                            <label className="text-xs">
                                Reason (for a withdrawal, deferral…)
                                <input
                                    className="mt-1 block w-full rounded-md border border-black px-2 py-1 text-sm"
                                    value={reason}
                                    onChange={(ev) =>
                                        setReason(ev.target.value)
                                    }
                                />
                            </label>
                            <label className="text-xs sm:col-span-2">
                                Enrolment notes
                                <textarea
                                    className="mt-1 block w-full rounded-md border border-black px-2 py-1 text-sm"
                                    rows={2}
                                    value={enrolNotes}
                                    onChange={(ev) =>
                                        setEnrolNotes(ev.target.value)
                                    }
                                />
                            </label>
                        </div>
                        <button
                            type="button"
                            className={`${smallButton} mt-3`}
                            onClick={() =>
                                void saveEnrolment(student, {
                                    status,
                                    enrolledAt,
                                    startDate,
                                    endDate,
                                    statusDate,
                                    reason,
                                    notes: enrolNotes,
                                })
                            }
                        >
                            Save enrolment
                        </button>
                        {e && e.history.length > 0 && (
                            <ul className="mt-3 max-w-2xl space-y-1 text-xs text-muted-foreground">
                                {e.history
                                    .slice()
                                    .reverse()
                                    .map((h, i) => (
                                        <li key={i}>
                                            {new Date(h.at).toLocaleString(
                                                DATE_LOCALE,
                                            )}{" "}
                                            · {h.byName}: {h.change}
                                        </li>
                                    ))}
                            </ul>
                        )}
                    </td>
                </tr>
            )}
        </>
    );
}
