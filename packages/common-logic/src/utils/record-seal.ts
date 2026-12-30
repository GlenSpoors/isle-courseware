/**
 * Tamper evidence for the records of who accepted the terms and who opened what. Each finished day (UTC) gets a seal:
 * the fingerprint of that day's records, chained to the seal before it, then time-stamped by an independent service
 * (RFC 3161). A record changed, added or removed afterwards no longer matches its day's seal. Only the seal's
 * fingerprint is sent to the time-stamping service. The web app checks the seals; the background worker makes them.
 *
 * Works on the raw collections (`db` is a MongoDB database), so both apps share one description of what is sealed.
 */
import { createHash, randomBytes } from "node:crypto";

const DAY_MS = 24 * 60 * 60 * 1000;
/** A day is sealed a little after it ends, so nothing still being written is missed. */
const GRACE_MS = 10 * 60 * 1000;

export const SEALS = "recordseals";

/** What is sealed, and the fields written into each record's line, in this order. Changing this breaks old seals. */
export const RECORD_SOURCES = {
    access: {
        collection: "accessrecords",
        fields: [
            "userId",
            "email",
            "kind",
            "courseId",
            "lessonId",
            "item",
            "file",
            "ip",
            "userAgent",
        ],
    },
    acceptance: {
        collection: "termsacceptances",
        fields: [
            "userId",
            "email",
            "context",
            "termsVersion",
            "privacyVersion",
            "wording",
            "item",
            "ip",
            "userAgent",
        ],
    },
} as const;

export type RecordSource = keyof typeof RECORD_SOURCES;
const SOURCE_NAMES = Object.keys(RECORD_SOURCES) as RecordSource[];
const SOURCE_WORDS: Record<RecordSource, string> = {
    access: "access records",
    acceptance: "terms acceptances",
};

export interface RecordSeal {
    domain: any;
    day: string;
    previous: string;
    access: { count: number; digest: string };
    acceptance: { count: number; digest: string };
    hash: string;
    sealedAt: Date;
    // The time-stamping service's signed answer (DER, base64).
    timestamp?: { server: string; token: string; at: Date };
    // Set when the day's access records were deleted under the keeping time (the seal itself stays).
    accessDeletedAt?: Date;
}

export const sha256 = (value: string | Uint8Array) =>
    createHash("sha256").update(value).digest("hex");

const dayOf = (date: Date) => date.toISOString().slice(0, 10);
const dayStart = (day: string) => new Date(`${day}T00:00:00.000Z`);
const nextDay = (day: string) =>
    dayOf(new Date(dayStart(day).getTime() + DAY_MS));

export const recordLine = (record: any, fields: readonly string[]) =>
    JSON.stringify([
        String(record._id),
        new Date(record.at).toISOString(),
        ...fields.map((field) => String(record[field] ?? "")),
    ]);

/** The day's records as the text that is fingerprinted: one line each, oldest first. */
export async function dayRecords(
    db: any,
    domain: any,
    source: RecordSource,
    day: string,
): Promise<{ count: number; text: string; digest: string }> {
    const { collection, fields } = RECORD_SOURCES[source];
    const rows = await db
        .collection(collection)
        .find({
            domain,
            at: { $gte: dayStart(day), $lt: dayStart(nextDay(day)) },
        })
        .sort({ at: 1, _id: 1 })
        .toArray();
    const text = rows
        .map((row: any) => recordLine(row, fields) + "\n")
        .join("");
    return { count: rows.length, text, digest: sha256(text) };
}

/** The seal as plain text. Its SHA-256 is the seal's fingerprint, and what is time-stamped. */
export const sealText = (seal: Omit<RecordSeal, "hash" | "sealedAt">) =>
    [
        "records-seal 1",
        `site: ${seal.domain}`,
        `day: ${seal.day}`,
        `previous: ${seal.previous || "none"}`,
        `access: ${seal.access.count} ${seal.access.digest}`,
        `acceptance: ${seal.acceptance.count} ${seal.acceptance.digest}`,
        "",
    ].join("\n");

/** Seals every finished day that has records and comes after the last sealed one. Returns how many were made. */
export async function sealRecords(
    db: any,
    domain: any,
    now: Date = new Date(),
): Promise<number> {
    const seals = db.collection(SEALS);
    await seals.createIndex({ domain: 1, day: 1 }, { unique: true });
    const today = dayOf(new Date(now.getTime() - GRACE_MS));
    let [last] = await seals
        .find({ domain })
        .sort({ day: -1 })
        .limit(1)
        .toArray();
    let made = 0;
    for (;;) {
        const from = last ? dayStart(nextDay(last.day)) : new Date(0);
        let earliest: Date | null = null;
        for (const source of SOURCE_NAMES) {
            const [row] = await db
                .collection(RECORD_SOURCES[source].collection)
                .find({ domain, at: { $gte: from, $lt: dayStart(today) } })
                .sort({ at: 1 })
                .limit(1)
                .toArray();
            if (row && (!earliest || row.at < earliest)) earliest = row.at;
        }
        if (!earliest) return made;
        const day = dayOf(earliest);
        const access = await dayRecords(db, domain, "access", day);
        const acceptance = await dayRecords(db, domain, "acceptance", day);
        const body = {
            domain,
            day,
            previous: last?.hash ?? "",
            access: { count: access.count, digest: access.digest },
            acceptance: {
                count: acceptance.count,
                digest: acceptance.digest,
            },
        };
        const seal: RecordSeal = {
            ...body,
            hash: sha256(sealText(body)),
            sealedAt: now,
        };
        try {
            await seals.insertOne({ ...seal });
        } catch (err: any) {
            // Sealed by another run in the meantime.
            if (err?.code === 11000) return made;
            throw err;
        }
        last = seal;
        made++;
    }
}

export interface RecordCheck {
    days: number;
    records: number;
    unstamped: number;
    problems: string[];
}

/** Compares every seal with the records as they are now. An empty list of problems means nothing has changed. */
export async function verifyRecords(
    db: any,
    domain: any,
): Promise<RecordCheck> {
    const seals: RecordSeal[] = await db
        .collection(SEALS)
        .find({ domain })
        .sort({ day: 1 })
        .toArray();
    const problems: string[] = [];
    let previous = "";
    let records = 0;
    for (const seal of seals) {
        if (seal.previous !== previous) {
            problems.push(
                `${seal.day}: this seal does not follow on from the one before it (a seal was removed or changed).`,
            );
        }
        if (sha256(sealText(seal)) !== seal.hash) {
            problems.push(`${seal.day}: the seal itself has been changed.`);
        }
        for (const source of SOURCE_NAMES) {
            if (source === "access" && seal.accessDeletedAt) continue;
            const now = await dayRecords(db, domain, source, seal.day);
            records += now.count;
            if (now.count !== seal[source].count) {
                problems.push(
                    `${seal.day}: ${seal[source].count} ${SOURCE_WORDS[source]} were sealed, ${now.count} are there now.`,
                );
            } else if (now.digest !== seal[source].digest) {
                problems.push(
                    `${seal.day}: the ${SOURCE_WORDS[source]} have been changed.`,
                );
            }
        }
        if (
            seal.timestamp &&
            !Buffer.from(seal.timestamp.token, "base64").includes(
                Buffer.from(seal.hash, "hex"),
            )
        ) {
            problems.push(
                `${seal.day}: the time stamp does not belong to this seal.`,
            );
        }
        previous = seal.hash;
    }

    // Records dated on or before the last sealed day, on a day that has no seal: put in afterwards.
    const lastDay = seals[seals.length - 1]?.day;
    if (lastDay) {
        const sealed = new Set(seals.map((s) => s.day));
        for (const source of SOURCE_NAMES) {
            const days = await db
                .collection(RECORD_SOURCES[source].collection)
                .aggregate([
                    {
                        $match: {
                            domain,
                            at: { $lt: dayStart(nextDay(lastDay)) },
                        },
                    },
                    {
                        $group: {
                            _id: {
                                $dateToString: {
                                    format: "%Y-%m-%d",
                                    date: "$at",
                                },
                            },
                        },
                    },
                ])
                .toArray();
            for (const { _id: day } of days) {
                if (!sealed.has(day)) {
                    problems.push(
                        `${day}: there are ${SOURCE_WORDS[source]} for a day that had none when sealing passed it.`,
                    );
                }
            }
        }
    }
    return {
        days: seals.length,
        records,
        unstamped: seals.filter((s) => !s.timestamp).length,
        problems,
    };
}

/** Deletes access records older than the keeping time, on sealed days only. The seals stay. 0 months keeps all. */
export async function deleteOldAccess(
    db: any,
    domain: any,
    keepMonths: number,
    now: Date = new Date(),
): Promise<number> {
    if (!(keepMonths > 0)) return 0;
    const cut = new Date(now);
    cut.setUTCMonth(cut.getUTCMonth() - keepMonths);
    const seals: RecordSeal[] = await db
        .collection(SEALS)
        .find({
            domain,
            day: { $lt: dayOf(cut) },
            accessDeletedAt: { $exists: false },
        })
        .toArray();
    let deleted = 0;
    for (const seal of seals) {
        const result = await db
            .collection(RECORD_SOURCES.access.collection)
            .deleteMany({
                domain,
                at: {
                    $gte: dayStart(seal.day),
                    $lt: dayStart(nextDay(seal.day)),
                },
            });
        deleted += result.deletedCount ?? 0;
        await db
            .collection(SEALS)
            .updateOne(
                { domain, day: seal.day },
                { $set: { accessDeletedAt: now } },
            );
    }
    return deleted;
}

// ---- RFC 3161 time stamps (just enough of the format to ask and to read the answer)

/** The request: "sign the time against this SHA-256", with a one-off number and the signer's certificate included. */
export function timestampRequest(hashHex: string, nonce: Buffer): Buffer {
    const hash = Buffer.from(hashHex, "hex");
    if (hash.length !== 32) throw new Error("A SHA-256 fingerprint is needed.");
    const sha256Algorithm = Buffer.from(
        "300d06096086480165030402010500",
        "hex",
    );
    const body = Buffer.concat([
        Buffer.from([0x02, 0x01, 0x01]),
        Buffer.from([0x30, sha256Algorithm.length + 2 + hash.length]),
        sha256Algorithm,
        Buffer.from([0x04, hash.length]),
        hash,
        Buffer.from([0x02, nonce.length]),
        nonce,
        Buffer.from([0x01, 0x01, 0xff]),
    ]);
    return Buffer.concat([Buffer.from([0x30, body.length]), body]);
}

/** Where the contents of the DER element at `at` start and end. */
function element(data: Buffer, at: number) {
    let length = data[at + 1];
    let start = at + 2;
    if (length & 0x80) {
        const bytes = length & 0x7f;
        length = 0;
        for (let i = 0; i < bytes; i++) length = length * 256 + data[start++];
    }
    return { tag: data[at], start, end: start + length };
}

/** Throws unless the answer grants a time stamp for this fingerprint and this request. */
export function checkTimestampAnswer(
    answer: Buffer,
    hashHex: string,
    nonce: Buffer,
) {
    const outer = element(answer, 0);
    const statusInfo = element(answer, outer.start);
    const status = element(answer, statusInfo.start);
    if (outer.tag !== 0x30 || status.tag !== 0x02 || answer[status.start] > 1) {
        throw new Error("The time-stamping service refused the request.");
    }
    if (
        !answer.includes(Buffer.from(hashHex, "hex")) ||
        !answer.includes(nonce)
    ) {
        throw new Error("The time stamp is for something else.");
    }
}

async function askForTimestamp(server: string, hashHex: string) {
    const nonce = randomBytes(8);
    // A positive number without a leading zero byte.
    nonce[0] = (nonce[0] & 0x7f) | 0x40;
    const response = await fetch(server, {
        method: "POST",
        headers: { "Content-Type": "application/timestamp-query" },
        body: new Uint8Array(timestampRequest(hashHex, nonce)),
        signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error(`${server} answered ${response.status}`);
    const answer = Buffer.from(await response.arrayBuffer());
    checkTimestampAnswer(answer, hashHex, nonce);
    return answer.toString("base64");
}

/**
 * Time-stamps the seals that have none yet, trying each service in turn. A seal that cannot be stamped now is left for
 * the next run. Returns how many were stamped and the last failure, if any.
 */
export async function stampSeals(
    db: any,
    domain: any,
    servers: string[],
    ask: (server: string, hash: string) => Promise<string> = askForTimestamp,
): Promise<{ stamped: number; error?: string }> {
    if (!servers.length) return { stamped: 0 };
    const waiting: RecordSeal[] = await db
        .collection(SEALS)
        .find({ domain, timestamp: { $exists: false } })
        .sort({ day: 1 })
        .limit(30)
        .toArray();
    let stamped = 0;
    let failure: string | undefined;
    for (const seal of waiting) {
        let done = false;
        for (const server of servers) {
            try {
                const token = await ask(server, seal.hash);
                await db
                    .collection(SEALS)
                    .updateOne(
                        { domain, day: seal.day },
                        {
                            $set: {
                                timestamp: { server, token, at: new Date() },
                            },
                        },
                    );
                stamped++;
                done = true;
                break;
            } catch (err: any) {
                failure = `${server}: ${err.message}`;
            }
        }
        // No service is answering: wait for the next run rather than trying every seal.
        if (!done) break;
    }
    return { stamped, error: failure };
}
