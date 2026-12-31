"use client";

import {
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import { AddressContext } from "@components/contexts";
import { DATE_LOCALE, FetchBuilder } from "@courselit/utils";
import { useToast } from "@courselit/components-library";
import { TOAST_TITLE_ERROR } from "@ui-config/strings";
import { download, parseCsv, toCsv } from "./csv";
import { DEFAULT_GRADE_BANDS, gradeFor, type GradeBand } from "@/lib/grades";

interface Course {
    courseId: string;
    title: string;
}
interface Assessment {
    assessmentId: string;
    courseId: string;
    title: string;
    category: string;
    maxMark: number;
    weight: number;
    lessonId: string;
    dueDate: string;
    archived: boolean;
}
interface Student {
    userId: string;
    name: string;
    email: string;
    studentNumber: string;
    enrolled: Record<string, string>;
}
interface MarkRow {
    a: string;
    u: string;
    v: number | null;
    r: boolean;
    n: string;
}
interface Entry {
    assessmentId: string;
    userId: string;
    value?: number | null;
    released?: boolean;
    note?: string;
}
interface Change {
    entry: Entry;
    label: string;
    before: string;
    after: string;
}

const btn =
    "rounded-md border border-black bg-white px-2 py-1 text-xs text-black hover:bg-neutral-200 disabled:opacity-40";
const field = "rounded-md border border-black px-2 py-1 text-sm";

const round2 = (n: number) => Math.round(n * 100) / 100;
const display = (s: Student) => s.name || s.email.split("@")[0];

const OPS = [
    { value: "set", label: "Set to", needsValue: true },
    { value: "add", label: "Add", needsValue: true },
    { value: "subtract", label: "Subtract", needsValue: true },
    { value: "scale", label: "Scale to % of current", needsValue: true },
    { value: "penalty", label: "Deduct % (late penalty)", needsValue: true },
    { value: "clear", label: "Clear the mark", needsValue: false },
    { value: "release", label: "Release to students", needsValue: false },
    { value: "hide", label: "Hide from students", needsValue: false },
];

/** The master marks repository: every course's marks in one table. */
export default function MarksMaster({
    courses,
    reloadKey,
}: {
    courses: Course[];
    reloadKey: number;
}) {
    const address = useContext(AddressContext);
    const { toast } = useToast();

    const [assessments, setAssessments] = useState<Assessment[]>([]);
    const [students, setStudents] = useState<Student[]>([]);
    const [marks, setMarks] = useState<MarkRow[]>([]);
    const [lessons, setLessons] = useState<
        Record<string, { lessonId: string; title: string }[]>
    >({});

    const [course, setCourse] = useState("");
    const [category, setCategory] = useState("");
    const [query, setQuery] = useState("");
    const [show, setShow] = useState("all");
    const [min, setMin] = useState("");
    const [max, setMax] = useState("");
    const [showArchived, setShowArchived] = useState(false);
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [focus, setFocus] = useState<{ a: string; u: string } | null>(null);

    const [op, setOp] = useState("set");
    const [opAssessment, setOpAssessment] = useState("");
    const [opValue, setOpValue] = useState("");
    const [reason, setReason] = useState("");
    const [pending, setPending] = useState<Change[] | null>(null);
    const [clamped, setClamped] = useState(0);
    const [importName, setImportName] = useState("");
    const [reset, setReset] = useState(0);
    const fileInput = useRef<HTMLInputElement>(null);
    // Grade bands (HD, D, C, P, F by default), shown beside each student's total; editable under the table.
    const [bands, setBands] = useState<GradeBand[]>(DEFAULT_GRADE_BANDS);
    const [bandsText, setBandsText] = useState("");
    // Courses with their own bands ({ courseId: bands }), and whether the editor below is for the chosen course only.
    const [courseBands, setCourseBands] = useState<Record<string, GradeBand[]>>(
        {},
    );
    const [bandsFor, setBandsFor] = useState<"all" | "course">("all");
    const textOf = (list: GradeBand[]) =>
        list
            .map((b) => `${b.grade} ${b.min} ${b.label ?? ""}`.trim())
            .join("\n");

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
    useEffect(() => {
        graph({ query: `query { g: getGradeBands }` })
            .then((r: any) => {
                const list: GradeBand[] = r?.g?.bands?.length
                    ? r.g.bands
                    : DEFAULT_GRADE_BANDS;
                setBands(list);
                setCourseBands(r?.g?.courses ?? {});
                setBandsText(
                    list
                        .map((b) =>
                            `${b.grade} ${b.min} ${b.label ?? ""}`.trim(),
                        )
                        .join("\n"),
                );
            })
            .catch(() => undefined);
    }, [graph]);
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
                query: `query { o: getMarksOverview }`,
            });
            setAssessments(response.o?.assessments ?? []);
            setStudents(response.o?.students ?? []);
            setMarks(response.o?.marks ?? []);
        } catch (err: any) {
            fail(err);
        }
    }, [graph, fail]);

    useEffect(() => {
        void load();
    }, [load, reloadKey]);

    // The activities of each course, for linking assessments to them.
    useEffect(() => {
        (async () => {
            const result: typeof lessons = {};
            for (const c of courses) {
                try {
                    const response = await graph({
                        query: `query ($c: String!) { l: getCourseActivities(courseId: $c) }`,
                        variables: { c: c.courseId },
                    });
                    result[c.courseId] = response.l ?? [];
                } catch {
                    result[c.courseId] = [];
                }
            }
            setLessons(result);
        })();
    }, [courses, graph]);

    const courseTitle = useMemo(
        () => new Map(courses.map((c) => [c.courseId, c.title])),
        [courses],
    );
    const markMap = useMemo(
        () => new Map(marks.map((m) => [`${m.a}|${m.u}`, m])),
        [marks],
    );
    const categories = useMemo(
        () =>
            Array.from(
                new Set(assessments.map((a) => a.category).filter(Boolean)),
            ).sort(),
        [assessments],
    );

    const cols = useMemo(
        () =>
            assessments.filter(
                (a) =>
                    (showArchived || !a.archived) &&
                    (!course || a.courseId === course) &&
                    (!category || a.category === category),
            ),
        [assessments, course, category, showArchived],
    );

    const totalOf = useCallback(
        (student: Student, courseId: string) => {
            let sum = 0;
            let weights = 0;
            for (const a of assessments) {
                if (a.courseId !== courseId || a.archived || a.weight <= 0)
                    continue;
                const m = markMap.get(`${a.assessmentId}|${student.userId}`);
                if (!m || m.v === null) continue;
                sum += (m.v / a.maxMark) * a.weight;
                weights += a.weight;
            }
            return weights ? (sum / weights) * 100 : null;
        },
        [assessments, markMap],
    );

    const rows = useMemo(() => {
        const q = query.trim().toLowerCase();
        return students.filter((s) => {
            const inCourse = course
                ? !!s.enrolled[course]
                : cols.some((a) => s.enrolled[a.courseId]) ||
                  Object.keys(s.enrolled).length > 0;
            if (!inCourse) return false;
            if (
                q &&
                !`${s.name} ${s.email} ${s.studentNumber}`
                    .toLowerCase()
                    .includes(q)
            ) {
                return false;
            }
            const mine = cols.filter((a) => s.enrolled[a.courseId]);
            if (show === "missing") {
                if (
                    !mine.some(
                        (a) =>
                            markMap.get(`${a.assessmentId}|${s.userId}`)?.v ==
                            null,
                    )
                ) {
                    return false;
                }
            }
            if (show === "unreleased") {
                if (
                    !mine.some((a) => {
                        const m = markMap.get(`${a.assessmentId}|${s.userId}`);
                        return m && m.v !== null && !m.r;
                    })
                ) {
                    return false;
                }
            }
            if (course && (min || max)) {
                const total = totalOf(s, course);
                if (total === null) return false;
                if (min && total < Number(min)) return false;
                if (max && total > Number(max)) return false;
            }
            return true;
        });
    }, [students, course, cols, query, show, min, max, markMap, totalOf]);

    // ---- saving ----

    const save = async (entries: Entry[], why?: string) => {
        if (!entries.length) return true;
        try {
            await graph({
                query: `mutation ($e: String!, $r: String) { r: setMarks(entries: $e, reason: $r) }`,
                variables: { e: JSON.stringify(entries), r: why ?? null },
            });
            await load();
            return true;
        } catch (err: any) {
            fail(err);
            await load();
            // Make the boxes show what is saved, not what was typed.
            setReset((n) => n + 1);
            return false;
        }
    };

    const saveCell = (a: Assessment, s: Student, text: string) => {
        const current = markMap.get(`${a.assessmentId}|${s.userId}`)?.v ?? null;
        const next = text.trim() === "" ? null : Number(text);
        if (next === current) return;
        if (next !== null && !Number.isFinite(next)) return;
        void save([
            { assessmentId: a.assessmentId, userId: s.userId, value: next },
        ]);
    };

    // ---- batch ----

    const buildBatch = () => {
        const targets = rows.filter(
            (s) => !selected.size || selected.has(s.userId),
        );
        const targetCols = cols.filter(
            (a) =>
                !a.archived &&
                (!opAssessment || a.assessmentId === opAssessment),
        );
        const spec = OPS.find((o) => o.value === op)!;
        const x = Number(opValue);
        if (spec.needsValue && (opValue.trim() === "" || !Number.isFinite(x))) {
            toast({
                title: "Enter a number first",
                variant: "destructive",
            });
            return;
        }
        if (!reason.trim()) {
            toast({
                title: "Give a reason",
                description: "It is kept in each mark's history.",
                variant: "destructive",
            });
            return;
        }
        const changes: Change[] = [];
        let clampedCount = 0;
        for (const s of targets) {
            for (const a of targetCols) {
                if (!s.enrolled[a.courseId]) continue;
                const m = markMap.get(`${a.assessmentId}|${s.userId}`);
                const cur = m?.v ?? null;
                const label = `${display(s)} · ${a.title}`;
                const entry: Entry = {
                    assessmentId: a.assessmentId,
                    userId: s.userId,
                };
                if (op === "release" || op === "hide") {
                    if (cur === null) continue;
                    const to = op === "release";
                    if (!!m?.r === to) continue;
                    entry.released = to;
                    changes.push({
                        entry,
                        label,
                        before: m?.r ? "released" : "hidden",
                        after: to ? "released" : "hidden",
                    });
                    continue;
                }
                let next: number | null;
                if (op === "clear") {
                    if (cur === null) continue;
                    next = null;
                } else if (op === "set") {
                    next = x;
                } else {
                    if (cur === null) continue;
                    next =
                        op === "add"
                            ? cur + x
                            : op === "subtract"
                              ? cur - x
                              : op === "scale"
                                ? (cur * x) / 100
                                : cur * (1 - x / 100);
                }
                if (next !== null) {
                    const bounded = Math.min(
                        Math.max(round2(next), 0),
                        a.maxMark,
                    );
                    if (bounded !== round2(next)) clampedCount++;
                    next = bounded;
                }
                if (next === cur) continue;
                entry.value = next;
                changes.push({
                    entry,
                    label,
                    before: cur === null ? "–" : String(cur),
                    after: next === null ? "–" : String(next),
                });
            }
        }
        setClamped(clampedCount);
        setPending(changes);
    };

    const applyPending = async () => {
        if (!pending) return;
        const ok = await save(
            pending.map((c) => c.entry),
            reason.trim(),
        );
        if (ok) {
            toast({
                title: `${pending.length} change${pending.length === 1 ? "" : "s"} saved`,
            });
            setPending(null);
        }
    };

    // ---- CSV ----

    const headerOf = (a: Assessment) =>
        `${courseTitle.get(a.courseId) ?? ""}: ${a.title} (max ${a.maxMark}) [${a.assessmentId}]`;

    const exportCsv = () => {
        const header = [
            "Student number",
            "Name",
            "Email",
            ...cols.map(headerOf),
            ...(course ? ["Total % so far"] : []),
        ];
        const body = rows.map((s) => [
            s.studentNumber,
            s.name,
            s.email,
            ...cols.map(
                (a) => markMap.get(`${a.assessmentId}|${s.userId}`)?.v ?? "",
            ),
            ...(course
                ? [
                      (() => {
                          const t = totalOf(s, course);
                          return t === null ? "" : Math.round(t * 10) / 10;
                      })(),
                  ]
                : []),
        ]);
        download(
            `marks-${new Date().toISOString().slice(0, 10)}.csv`,
            toCsv([header, ...body]),
        );
    };

    const importCsv = async (file: File) => {
        const table = parseCsv(await file.text());
        if (table.length < 2) {
            toast({ title: "That file has no rows", variant: "destructive" });
            return;
        }
        const header = table[0];
        const numberCol = header.findIndex((h) => /student number/i.test(h));
        if (numberCol < 0) {
            toast({
                title: "No 'Student number' column",
                description: "Use a file made by Export CSV.",
                variant: "destructive",
            });
            return;
        }
        const byId = new Map(assessments.map((a) => [a.assessmentId, a]));
        const colIds = header.map((h) => /\[([^\]]+)\]\s*$/.exec(h)?.[1] ?? "");
        const byNumber = new Map(students.map((s) => [s.studentNumber, s]));
        const changes: Change[] = [];
        const problems: string[] = [];
        for (const row of table.slice(1)) {
            const s = byNumber.get((row[numberCol] ?? "").trim());
            if (!s) {
                problems.push(
                    `Unknown student number "${row[numberCol] ?? ""}"`,
                );
                continue;
            }
            row.forEach((text, i) => {
                const a = byId.get(colIds[i]);
                const t = (text ?? "").trim();
                if (!a || t === "") return;
                const v = Number(t);
                if (!Number.isFinite(v) || v < 0 || v > a.maxMark) {
                    problems.push(
                        `${display(s)} · ${a.title}: "${t}" is not between 0 and ${a.maxMark}`,
                    );
                    return;
                }
                if (!s.enrolled[a.courseId]) {
                    problems.push(
                        `${display(s)} is not enrolled for ${a.title}`,
                    );
                    return;
                }
                const cur =
                    markMap.get(`${a.assessmentId}|${s.userId}`)?.v ?? null;
                if (cur === v) return;
                changes.push({
                    entry: {
                        assessmentId: a.assessmentId,
                        userId: s.userId,
                        value: v,
                    },
                    label: `${display(s)} · ${a.title}`,
                    before: cur === null ? "–" : String(cur),
                    after: String(v),
                });
            });
        }
        if (problems.length) {
            toast({
                title: `${problems.length} cell${problems.length === 1 ? "" : "s"} skipped`,
                description: problems.slice(0, 4).join("; "),
                variant: "destructive",
            });
        }
        setClamped(0);
        setReason(`CSV import: ${file.name}`);
        setImportName(file.name);
        setPending(changes);
    };

    const focused = focus
        ? {
              a: assessments.find((x) => x.assessmentId === focus.a),
              s: students.find((x) => x.userId === focus.u),
              m: markMap.get(`${focus.a}|${focus.u}`),
          }
        : null;

    const toggle = (userId: string) =>
        setSelected((set) => {
            const next = new Set(set);
            if (next.has(userId)) next.delete(userId);
            else next.add(userId);
            return next;
        });

    return (
        <div className="space-y-4">
            {/* Filters */}
            <div
                className="flex flex-wrap items-end gap-2"
                data-testid="marks-filters"
            >
                <label className="text-xs">
                    Course
                    <select
                        className={`${field} mt-1 block`}
                        value={course}
                        onChange={(e) => {
                            setCourse(e.target.value);
                            setOpAssessment("");
                        }}
                    >
                        <option value="">All my courses</option>
                        {courses.map((c) => (
                            <option key={c.courseId} value={c.courseId}>
                                {c.title}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="text-xs">
                    Category
                    <select
                        className={`${field} mt-1 block`}
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                    >
                        <option value="">All</option>
                        {categories.map((c) => (
                            <option key={c} value={c}>
                                {c}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="text-xs">
                    Search
                    <input
                        className={`${field} mt-1 block w-44`}
                        value={query}
                        placeholder="Name, email or number"
                        onChange={(e) => setQuery(e.target.value)}
                    />
                </label>
                <label className="text-xs">
                    Show
                    <select
                        className={`${field} mt-1 block`}
                        value={show}
                        onChange={(e) => setShow(e.target.value)}
                    >
                        <option value="all">All students</option>
                        <option value="missing">Missing a mark</option>
                        <option value="unreleased">
                            With unreleased marks
                        </option>
                    </select>
                </label>
                {course && (
                    <>
                        <label className="text-xs">
                            Total from %
                            <input
                                type="number"
                                className={`${field} mt-1 block w-20`}
                                value={min}
                                onChange={(e) => setMin(e.target.value)}
                            />
                        </label>
                        <label className="text-xs">
                            to %
                            <input
                                type="number"
                                className={`${field} mt-1 block w-20`}
                                value={max}
                                onChange={(e) => setMax(e.target.value)}
                            />
                        </label>
                    </>
                )}
                <label className="flex items-center gap-1 text-xs">
                    <input
                        type="checkbox"
                        checked={showArchived}
                        onChange={(e) => setShowArchived(e.target.checked)}
                    />
                    Archived columns
                </label>
                <div className="ml-auto flex gap-2">
                    <button
                        type="button"
                        className={btn}
                        onClick={exportCsv}
                        disabled={!rows.length || !cols.length}
                    >
                        Export CSV
                    </button>
                    <button
                        type="button"
                        className={btn}
                        onClick={() => fileInput.current?.click()}
                    >
                        Import CSV…
                    </button>
                    <input
                        ref={fileInput}
                        type="file"
                        accept=".csv,text/csv"
                        className="hidden"
                        onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void importCsv(file);
                            e.target.value = "";
                        }}
                    />
                </div>
            </div>

            {/* Table */}
            {cols.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                    No assessments yet for this selection. Add one below.
                </p>
            ) : (
                <div className="overflow-x-auto" data-testid="marks-table">
                    <table className="border-collapse text-sm">
                        <thead>
                            <tr className="border-b border-black text-left align-bottom">
                                <th className="p-1">
                                    <input
                                        type="checkbox"
                                        aria-label="Select all shown"
                                        checked={
                                            rows.length > 0 &&
                                            rows.every((s) =>
                                                selected.has(s.userId),
                                            )
                                        }
                                        onChange={(e) =>
                                            setSelected(
                                                e.target.checked
                                                    ? new Set(
                                                          rows.map(
                                                              (s) => s.userId,
                                                          ),
                                                      )
                                                    : new Set(),
                                            )
                                        }
                                    />
                                </th>
                                <th className="p-1">Student</th>
                                <th className="p-1">No.</th>
                                {cols.map((a) => (
                                    <th
                                        key={a.assessmentId}
                                        className="min-w-24 p-1 text-center font-normal"
                                    >
                                        <div className="font-semibold">
                                            {a.title}
                                        </div>
                                        <div className="text-xs text-muted-foreground">
                                            {!course &&
                                                `${courseTitle.get(a.courseId) ?? ""} · `}
                                            /{a.maxMark}
                                            {a.weight ? ` · ${a.weight}%` : ""}
                                            {a.archived ? " · archived" : ""}
                                        </div>
                                    </th>
                                ))}
                                {course && (
                                    <th className="p-1 text-right">Total %</th>
                                )}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((s) => {
                                const total = course
                                    ? totalOf(s, course)
                                    : null;
                                return (
                                    <tr
                                        key={s.userId}
                                        className="border-b border-neutral-300"
                                    >
                                        <td className="p-1">
                                            <input
                                                type="checkbox"
                                                aria-label={`Select ${display(s)}`}
                                                checked={selected.has(s.userId)}
                                                onChange={() =>
                                                    toggle(s.userId)
                                                }
                                            />
                                        </td>
                                        <td className="whitespace-nowrap p-1">
                                            {display(s)}
                                            <a
                                                className="ml-2 text-xs underline"
                                                href={`/dashboard/marks/results?user=${encodeURIComponent(s.userId)}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                title="A printable results statement of the marks released to this student"
                                            >
                                                Statement
                                            </a>
                                        </td>
                                        <td className="p-1 font-mono text-xs">
                                            {s.studentNumber}
                                        </td>
                                        {cols.map((a) => {
                                            const state =
                                                s.enrolled[a.courseId];
                                            if (!state) {
                                                return (
                                                    <td
                                                        key={a.assessmentId}
                                                        className="p-1 text-center text-neutral-300"
                                                    >
                                                        –
                                                    </td>
                                                );
                                            }
                                            const m = markMap.get(
                                                `${a.assessmentId}|${s.userId}`,
                                            );
                                            const isFocus =
                                                focus?.a === a.assessmentId &&
                                                focus?.u === s.userId;
                                            return (
                                                <td
                                                    key={a.assessmentId}
                                                    className="p-1 text-center"
                                                >
                                                    <input
                                                        key={`${a.assessmentId}|${s.userId}|${m?.v ?? ""}|${reset}`}
                                                        type="number"
                                                        min={0}
                                                        max={a.maxMark}
                                                        step="any"
                                                        defaultValue={
                                                            m?.v ?? ""
                                                        }
                                                        aria-label={`${display(s)}, ${a.title}`}
                                                        title={
                                                            state !== "enrolled"
                                                                ? `Enrolment: ${state}`
                                                                : m?.v != null
                                                                  ? m.r
                                                                      ? "Released to the student"
                                                                      : "Not released"
                                                                  : ""
                                                        }
                                                        className={`w-20 rounded-md border px-1 py-1 text-center ${isFocus ? "border-2 border-black" : "border-neutral-400"} ${m?.v != null && !m.r ? "bg-neutral-100 italic" : ""} ${state !== "enrolled" ? "line-through" : ""}`}
                                                        onFocus={() =>
                                                            setFocus({
                                                                a: a.assessmentId,
                                                                u: s.userId,
                                                            })
                                                        }
                                                        onBlur={(e) =>
                                                            saveCell(
                                                                a,
                                                                s,
                                                                e.target.value,
                                                            )
                                                        }
                                                        onKeyDown={(e) => {
                                                            if (
                                                                e.key ===
                                                                "Enter"
                                                            )
                                                                (
                                                                    e.target as HTMLInputElement
                                                                ).blur();
                                                        }}
                                                    />
                                                </td>
                                            );
                                        })}
                                        {course && (
                                            <td className="p-1 text-right">
                                                {total === null
                                                    ? "–"
                                                    : `${Math.round(total * 10) / 10}%`}
                                                {gradeFor(
                                                    total,
                                                    courseBands[course] ??
                                                        bands,
                                                ) && (
                                                    <strong className="ml-1">
                                                        {
                                                            gradeFor(
                                                                total,
                                                                courseBands[
                                                                    course
                                                                ] ?? bands,
                                                            )!.grade
                                                        }
                                                    </strong>
                                                )}
                                            </td>
                                        )}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                    {rows.length === 0 && (
                        <p className="p-2 text-sm text-muted-foreground">
                            No students match.
                        </p>
                    )}
                </div>
            )}
            <p className="text-xs text-muted-foreground">
                Italic grey boxes are marks students can&apos;t see yet. Type a
                mark and press Enter; the total counts the weighted assessments
                marked so far.
            </p>

            <details className="text-sm" data-testid="grade-bands">
                <summary className="cursor-pointer">Grade bands</summary>
                <p className="my-1 text-xs text-muted-foreground">
                    One per line: the grade, the lowest percentage for it, then
                    its name (for example &quot;HD 85 High Distinction&quot;).
                    The lowest must start at 0.
                </p>
                {course && (
                    <label className="mb-1 block text-xs">
                        These bands are for{" "}
                        <select
                            className="rounded border border-black bg-white p-1 text-black"
                            value={bandsFor}
                            data-testid="bands-scope"
                            onChange={(e) => {
                                const next = e.target.value as "all" | "course";
                                setBandsFor(next);
                                setBandsText(
                                    textOf(
                                        next === "course"
                                            ? (courseBands[course] ?? bands)
                                            : bands,
                                    ),
                                );
                            }}
                        >
                            <option value="all">
                                every course (the site&apos;s bands)
                            </option>
                            <option value="course">
                                only {courseTitle.get(course) ?? "this course"}
                            </option>
                        </select>
                        {courseBands[course] && (
                            <span className="ml-2 text-neutral-600">
                                This course has its own bands.
                            </span>
                        )}
                    </label>
                )}
                <textarea
                    className="h-28 w-full max-w-md rounded border border-black bg-white p-2 text-black"
                    value={bandsText}
                    onChange={(e) => setBandsText(e.target.value)}
                />
                <div>
                    <button
                        type="button"
                        className="mt-1 rounded-md border border-black bg-white px-3 py-1 text-black hover:bg-neutral-200"
                        onClick={async () => {
                            try {
                                const parsed = bandsText
                                    .split(/\r?\n/)
                                    .map((line) => line.trim())
                                    .filter(Boolean)
                                    .map((line) => {
                                        const m = line.match(
                                            /^(\S+)\s+(\d+(?:\.\d+)?)\s*(.*)$/,
                                        );
                                        return m
                                            ? {
                                                  grade: m[1],
                                                  min: Number(m[2]),
                                                  label: m[3],
                                              }
                                            : null;
                                    });
                                if (parsed.some((x) => !x))
                                    throw new Error(
                                        "Each line needs a grade and a percentage, e.g. HD 85 High Distinction",
                                    );
                                if (bandsFor === "course" && course) {
                                    const r: any = await graph({
                                        query: `mutation ($b: String, $c: String) { g: setGradeBands(bands: $b, courseId: $c) }`,
                                        variables: {
                                            b: JSON.stringify(parsed),
                                            c: course,
                                        },
                                    });
                                    setCourseBands((all) => ({
                                        ...all,
                                        [course]: r.g.bands,
                                    }));
                                } else {
                                    const r: any = await graph({
                                        query: `mutation ($b: String) { g: setGradeBands(bands: $b) }`,
                                        variables: {
                                            b: JSON.stringify(parsed),
                                        },
                                    });
                                    setBands(r.g.bands);
                                }
                            } catch (err: any) {
                                fail(err);
                            }
                        }}
                    >
                        Save grade bands
                    </button>
                    {course && courseBands[course] && (
                        <button
                            type="button"
                            className="ml-2 mt-1 rounded-md border border-black bg-white px-3 py-1 text-black hover:bg-neutral-200"
                            onClick={async () => {
                                try {
                                    await graph({
                                        query: `mutation ($c: String) { g: setGradeBands(courseId: $c) }`,
                                        variables: { c: course },
                                    });
                                    setCourseBands((all) => {
                                        const next = { ...all };
                                        delete next[course];
                                        return next;
                                    });
                                    setBandsFor("all");
                                    setBandsText(textOf(bands));
                                } catch (err: any) {
                                    fail(err);
                                }
                            }}
                        >
                            Use the site&apos;s bands for this course
                        </button>
                    )}
                </div>
            </details>

            {/* The chosen cell */}
            {focused?.a && focused.s && (
                <CellPanel
                    key={`${focus!.a}|${focus!.u}`}
                    assessment={focused.a}
                    student={focused.s}
                    mark={focused.m}
                    graph={graph}
                    fail={fail}
                    onSave={(entry, why) => save([entry], why)}
                />
            )}

            {/* Batch */}
            <section
                className="rounded-md border border-black p-3"
                data-testid="marks-batch"
            >
                <h3 className="mb-1 text-sm font-semibold">
                    Change many marks at once
                </h3>
                <p className="mb-2 text-xs text-muted-foreground">
                    Applies to{" "}
                    {selected.size
                        ? `the ${selected.size} ticked student${selected.size === 1 ? "" : "s"}`
                        : `all ${rows.length} students shown`}{" "}
                    in the columns shown. You can look at the changes before
                    they are saved.
                </p>
                <div className="flex flex-wrap items-end gap-2">
                    <label className="text-xs">
                        Action
                        <select
                            className={`${field} mt-1 block`}
                            value={op}
                            onChange={(e) => {
                                setOp(e.target.value);
                                setPending(null);
                            }}
                        >
                            {OPS.map((o) => (
                                <option key={o.value} value={o.value}>
                                    {o.label}
                                </option>
                            ))}
                        </select>
                    </label>
                    {OPS.find((o) => o.value === op)?.needsValue && (
                        <label className="text-xs">
                            Number
                            <input
                                type="number"
                                step="any"
                                className={`${field} mt-1 block w-24`}
                                value={opValue}
                                onChange={(e) => {
                                    setOpValue(e.target.value);
                                    setPending(null);
                                }}
                            />
                        </label>
                    )}
                    <label className="text-xs">
                        Column
                        <select
                            className={`${field} mt-1 block`}
                            value={opAssessment}
                            onChange={(e) => {
                                setOpAssessment(e.target.value);
                                setPending(null);
                            }}
                        >
                            <option value="">All columns shown</option>
                            {cols
                                .filter((a) => !a.archived)
                                .map((a) => (
                                    <option
                                        key={a.assessmentId}
                                        value={a.assessmentId}
                                    >
                                        {a.title}
                                    </option>
                                ))}
                        </select>
                    </label>
                    <label className="min-w-48 flex-1 text-xs">
                        Reason (kept in the history)
                        <input
                            className={`${field} mt-1 block w-full`}
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            placeholder="e.g. Late penalty, agreed with the student"
                        />
                    </label>
                    <button type="button" className={btn} onClick={buildBatch}>
                        Look at the changes
                    </button>
                </div>
                {pending && (
                    <div className="mt-3" data-testid="marks-preview">
                        <p className="text-sm">
                            {pending.length === 0
                                ? "Nothing would change."
                                : `${pending.length} change${pending.length === 1 ? "" : "s"}${importName ? ` from ${importName}` : ""}.`}
                            {clamped > 0 &&
                                ` ${clamped} would go past the limits and are held at 0 or the maximum.`}
                        </p>
                        {pending.length > 0 && (
                            <>
                                <ul className="my-2 max-h-40 overflow-y-auto text-xs">
                                    {pending.slice(0, 100).map((c, i) => (
                                        <li key={i}>
                                            {c.label}: {c.before} → {c.after}
                                        </li>
                                    ))}
                                    {pending.length > 100 && (
                                        <li>
                                            … and {pending.length - 100} more
                                        </li>
                                    )}
                                </ul>
                                <button
                                    type="button"
                                    className="rounded-md border border-black bg-black px-3 py-1 text-sm text-white"
                                    onClick={applyPending}
                                >
                                    Save these changes
                                </button>{" "}
                                <button
                                    type="button"
                                    className={btn}
                                    onClick={() => {
                                        setPending(null);
                                        setImportName("");
                                    }}
                                >
                                    Cancel
                                </button>
                            </>
                        )}
                    </div>
                )}
            </section>

            <AssessmentsPanel
                courses={courses}
                assessments={assessments}
                lessons={lessons}
                defaultCourse={course}
                graph={graph}
                fail={fail}
                reload={load}
            />
        </div>
    );
}

/** The chosen cell: release or hide it, add a note, and see every change to it. */
function CellPanel({
    assessment,
    student,
    mark,
    graph,
    fail,
    onSave,
}: {
    assessment: Assessment;
    student: Student;
    mark?: MarkRow;
    graph: (payload: any) => Promise<any>;
    fail: (err: any) => void;
    onSave: (entry: Entry, why?: string) => Promise<boolean>;
}) {
    const [history, setHistory] = useState<any[]>([]);
    const [note, setNote] = useState(mark?.n ?? "");
    const stamp = `${mark?.v}|${mark?.r}`;

    useEffect(() => {
        (async () => {
            try {
                const response = await graph({
                    query: `query ($a: String!, $u: String!) { h: getMarkHistory(assessmentId: $a, userId: $u) }`,
                    variables: {
                        a: assessment.assessmentId,
                        u: student.userId,
                    },
                });
                setHistory((response.h ?? []).slice().reverse());
            } catch (err: any) {
                fail(err);
            }
        })();
    }, [graph, fail, assessment.assessmentId, student.userId, stamp]);

    return (
        <section
            className="rounded-md border border-black bg-neutral-50 p-3 text-sm"
            data-testid="cell-panel"
        >
            <h3 className="font-semibold">
                {display(student)} · {assessment.title}
                {mark?.v != null
                    ? ` · ${mark.v} / ${assessment.maxMark}`
                    : " · no mark yet"}
            </h3>
            <div className="my-2 flex flex-wrap items-center gap-2">
                <button
                    type="button"
                    className={btn}
                    disabled={mark?.v == null}
                    onClick={() =>
                        void onSave(
                            {
                                assessmentId: assessment.assessmentId,
                                userId: student.userId,
                                released: !mark?.r,
                            },
                            mark?.r
                                ? "Hidden from the student"
                                : "Released to the student",
                        )
                    }
                >
                    {mark?.r
                        ? "Hide from the student"
                        : "Release to the student"}
                </button>
                <input
                    className={`${field} min-w-48 flex-1`}
                    placeholder="Note the student can see with the mark"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    aria-label="Note"
                />
                <button
                    type="button"
                    className={btn}
                    disabled={note === (mark?.n ?? "")}
                    onClick={() =>
                        void onSave(
                            {
                                assessmentId: assessment.assessmentId,
                                userId: student.userId,
                                note,
                            },
                            "Note changed",
                        )
                    }
                >
                    Save note
                </button>
            </div>
            {history.length > 0 && (
                <ul className="space-y-1 text-xs text-muted-foreground">
                    {history.map((h, i) => (
                        <li key={i}>
                            {new Date(h.at).toLocaleString(DATE_LOCALE)} ·{" "}
                            {h.byName}: {h.action}
                            {h.action === "set" || h.action === "clear"
                                ? ` ${h.from ?? "–"} → ${h.to ?? "–"}`
                                : ""}
                            {h.reason ? ` (${h.reason})` : ""}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

/** Add, change, archive or delete the things that are marked. */
function AssessmentsPanel({
    courses,
    assessments,
    lessons,
    defaultCourse,
    graph,
    fail,
    reload,
}: {
    courses: Course[];
    assessments: Assessment[];
    lessons: Record<string, { lessonId: string; title: string }[]>;
    defaultCourse: string;
    graph: (payload: any) => Promise<any>;
    fail: (err: any) => void;
    reload: () => Promise<void>;
}) {
    const [open, setOpen] = useState(false);
    const [newCourse, setNewCourse] = useState("");
    const [title, setTitle] = useState("");
    const [category, setCategory] = useState("");
    const [maxMark, setMaxMark] = useState("100");
    const [weight, setWeight] = useState("");
    const [lessonId, setLessonId] = useState("");
    const target = newCourse || defaultCourse || courses[0]?.courseId || "";

    const create = async () => {
        if (!title.trim() || !target) return;
        try {
            await graph({
                query: `mutation ($c: String!, $t: String!, $cat: String, $m: Float, $w: Float, $l: String) { a: createAssessment(courseId: $c, title: $t, category: $cat, maxMark: $m, weight: $w, lessonId: $l) }`,
                variables: {
                    c: target,
                    t: title,
                    cat: category,
                    m: Number(maxMark) || 100,
                    w: Number(weight) || 0,
                    l: lessonId || null,
                },
            });
            setTitle("");
            setWeight("");
            setLessonId("");
            await reload();
        } catch (err: any) {
            fail(err);
        }
    };

    const update = async (a: Assessment, fields: Record<string, unknown>) => {
        try {
            await graph({
                query: `mutation ($i: String!, $f: String!) { a: updateAssessment(assessmentId: $i, fields: $f) }`,
                variables: { i: a.assessmentId, f: JSON.stringify(fields) },
            });
            await reload();
        } catch (err: any) {
            fail(err);
            await reload();
        }
    };

    const remove = async (a: Assessment) => {
        if (!window.confirm(`Delete "${a.title}"?`)) return;
        try {
            await graph({
                query: `mutation ($i: String!) { ok: deleteAssessment(assessmentId: $i) }`,
                variables: { i: a.assessmentId },
            });
            await reload();
        } catch (err: any) {
            fail(err);
        }
    };

    const shown = assessments.filter(
        (a) => !defaultCourse || a.courseId === defaultCourse,
    );
    const weightTotals = new Map<string, number>();
    for (const a of assessments) {
        if (!a.archived)
            weightTotals.set(
                a.courseId,
                (weightTotals.get(a.courseId) ?? 0) + a.weight,
            );
    }

    return (
        <section
            className="rounded-md border border-black p-3"
            data-testid="assessments"
        >
            <button
                type="button"
                className="text-sm font-semibold"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
            >
                {open ? "▾" : "▸"} Assessments ({shown.length})
            </button>
            {open && (
                <div className="mt-2 space-y-3">
                    <p className="text-xs text-muted-foreground">
                        Each assessment is something marked, with a maximum and
                        a weight (its share of the course total, in %). Link it
                        to an activity to give marks from the feedback screen.
                        Marks are never deleted: an assessment that has marks
                        can only be archived.
                    </p>
                    {Array.from(weightTotals.entries())
                        .filter(
                            ([c, w]) =>
                                w > 0 &&
                                Math.abs(w - 100) > 0.01 &&
                                (!defaultCourse || c === defaultCourse),
                        )
                        .map(([c, w]) => (
                            <p key={c} className="text-xs">
                                Weights in{" "}
                                {courses.find((x) => x.courseId === c)?.title}{" "}
                                add up to {w}%, not 100%.
                            </p>
                        ))}
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-sm">
                            <thead>
                                <tr className="border-b border-black text-left text-xs">
                                    <th className="p-1">Title</th>
                                    <th className="p-1">Course</th>
                                    <th className="p-1">Category</th>
                                    <th className="p-1">Max</th>
                                    <th className="p-1">Weight %</th>
                                    <th className="p-1">Activity</th>
                                    <th className="p-1"></th>
                                </tr>
                            </thead>
                            <tbody>
                                {shown.map((a) => (
                                    <tr
                                        key={
                                            a.assessmentId +
                                            a.title +
                                            a.maxMark +
                                            a.weight +
                                            a.category +
                                            a.lessonId +
                                            a.archived
                                        }
                                        className={`border-b border-neutral-300 ${a.archived ? "opacity-50" : ""}`}
                                    >
                                        <td className="p-1">
                                            <input
                                                className={`${field} w-40`}
                                                defaultValue={a.title}
                                                onBlur={(e) =>
                                                    e.target.value !==
                                                        a.title &&
                                                    void update(a, {
                                                        title: e.target.value,
                                                    })
                                                }
                                                aria-label="Title"
                                            />
                                        </td>
                                        <td className="p-1 text-xs">
                                            {
                                                courses.find(
                                                    (c) =>
                                                        c.courseId ===
                                                        a.courseId,
                                                )?.title
                                            }
                                        </td>
                                        <td className="p-1">
                                            <input
                                                className={`${field} w-28`}
                                                defaultValue={a.category}
                                                onBlur={(e) =>
                                                    e.target.value !==
                                                        a.category &&
                                                    void update(a, {
                                                        category:
                                                            e.target.value,
                                                    })
                                                }
                                                aria-label="Category"
                                            />
                                        </td>
                                        <td className="p-1">
                                            <input
                                                type="number"
                                                className={`${field} w-20`}
                                                defaultValue={a.maxMark}
                                                onBlur={(e) =>
                                                    Number(e.target.value) !==
                                                        a.maxMark &&
                                                    void update(a, {
                                                        maxMark: Number(
                                                            e.target.value,
                                                        ),
                                                    })
                                                }
                                                aria-label="Maximum mark"
                                            />
                                        </td>
                                        <td className="p-1">
                                            <input
                                                type="number"
                                                className={`${field} w-20`}
                                                defaultValue={a.weight}
                                                onBlur={(e) =>
                                                    Number(e.target.value) !==
                                                        a.weight &&
                                                    void update(a, {
                                                        weight: Number(
                                                            e.target.value,
                                                        ),
                                                    })
                                                }
                                                aria-label="Weight"
                                            />
                                        </td>
                                        <td className="p-1">
                                            <select
                                                className={`${field} w-40`}
                                                value={a.lessonId}
                                                onChange={(e) =>
                                                    void update(a, {
                                                        lessonId:
                                                            e.target.value,
                                                    })
                                                }
                                                aria-label="Linked activity"
                                            >
                                                <option value="">(none)</option>
                                                {(
                                                    lessons[a.courseId] ?? []
                                                ).map((l) => (
                                                    <option
                                                        key={l.lessonId}
                                                        value={l.lessonId}
                                                    >
                                                        {l.title}
                                                    </option>
                                                ))}
                                            </select>
                                        </td>
                                        <td className="whitespace-nowrap p-1">
                                            <button
                                                type="button"
                                                className={btn}
                                                onClick={() =>
                                                    void update(a, {
                                                        archived: !a.archived,
                                                    })
                                                }
                                            >
                                                {a.archived
                                                    ? "Restore"
                                                    : "Archive"}
                                            </button>{" "}
                                            <button
                                                type="button"
                                                className={btn}
                                                onClick={() => void remove(a)}
                                            >
                                                Delete
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                        <label className="text-xs">
                            Course
                            <select
                                className={`${field} mt-1 block`}
                                value={target}
                                onChange={(e) => {
                                    setNewCourse(e.target.value);
                                    setLessonId("");
                                }}
                            >
                                {courses.map((c) => (
                                    <option key={c.courseId} value={c.courseId}>
                                        {c.title}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className="text-xs">
                            New assessment
                            <input
                                className={`${field} mt-1 block w-44`}
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="e.g. Recording task 1"
                            />
                        </label>
                        <label className="text-xs">
                            Category
                            <input
                                className={`${field} mt-1 block w-28`}
                                value={category}
                                onChange={(e) => setCategory(e.target.value)}
                                placeholder="Assignment"
                            />
                        </label>
                        <label className="text-xs">
                            Max
                            <input
                                type="number"
                                className={`${field} mt-1 block w-20`}
                                value={maxMark}
                                onChange={(e) => setMaxMark(e.target.value)}
                            />
                        </label>
                        <label className="text-xs">
                            Weight %
                            <input
                                type="number"
                                className={`${field} mt-1 block w-20`}
                                value={weight}
                                onChange={(e) => setWeight(e.target.value)}
                            />
                        </label>
                        <label className="text-xs">
                            Activity
                            <select
                                className={`${field} mt-1 block w-40`}
                                value={lessonId}
                                onChange={(e) => setLessonId(e.target.value)}
                            >
                                <option value="">(none)</option>
                                {(lessons[target] ?? []).map((l) => (
                                    <option key={l.lessonId} value={l.lessonId}>
                                        {l.title}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <button type="button" className={btn} onClick={create}>
                            Add
                        </button>
                    </div>
                </div>
            )}
        </section>
    );
}
