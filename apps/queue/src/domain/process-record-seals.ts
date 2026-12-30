import mongoose from "mongoose";
import {
    deleteOldAccess,
    sealRecords,
    stampSeals,
} from "@courselit/common-logic";
import { captureError, getDomainId } from "../observability/posthog";
import { logger } from "../logger";

/**
 * Seals each finished day's terms acceptances and access records, has the seal time-stamped, and deletes access
 * records older than the owner's keeping time. Runs every RECORD_SEAL_EVERY_MS (default 1 hour).
 * RECORD_TIMESTAMP_SERVERS: RFC 3161 services, tried in turn, separated by spaces; "off" asks none. Only a seal's
 * fingerprint is sent to them.
 */
const EVERY_MS = Number(process.env.RECORD_SEAL_EVERY_MS) || 60 * 60 * 1000;
const USUAL_SERVERS = "http://timestamp.digicert.com https://freetsa.org/tsr";

export function timestampServers(
    setting: string | undefined = process.env.RECORD_TIMESTAMP_SERVERS,
): string[] {
    const wanted = setting?.trim() || USUAL_SERVERS;
    if (wanted.toLowerCase() === "off") return [];
    return wanted.split(/[\s,]+/).filter((s) => /^https?:\/\//.test(s));
}

export async function sealAllRecords(now: Date = new Date()) {
    const db = mongoose.connection.db;
    if (!db) return;
    const domains: any[] = await db.collection("domains").find({}).toArray();
    for (const domain of domains) {
        await sealRecords(db, domain._id, now);
        const { error } = await stampSeals(db, domain._id, timestampServers());
        if (error) logger.warn(`Time stamp not received: ${error}`);
        const settings: any = await db
            .collection("protectionsettings")
            .findOne({ domain: domain._id });
        await deleteOldAccess(db, domain._id, settings?.keepMonths ?? 0, now);
    }
}

export async function processRecordSeals() {
    // eslint-disable-next-line no-constant-condition
    while (true) {
        try {
            await sealAllRecords();
        } catch (err: any) {
            logger.error(err);
            captureError({
                error: err,
                source: "processRecordSeals.loop",
                domainId: getDomainId(),
            });
        }
        await new Promise((resolve) => setTimeout(resolve, EVERY_MS));
    }
}
