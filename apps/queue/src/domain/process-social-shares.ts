import mongoose from "mongoose";
import { lockOldAccounts, runShares } from "@courselit/common-logic";
import { captureError, getDomainId } from "../observability/posthog";
import { logger } from "../logger";

/**
 * Posts the blog shares (to Bluesky, Facebook, LinkedIn) whose scheduled time has come. Runs every
 * SOCIAL_SHARE_EVERY_MS (default one minute). The same code posts "now" shares from the web app.
 */
const EVERY_MS = Number(process.env.SOCIAL_SHARE_EVERY_MS) || 60 * 1000;

export async function processSocialShares() {
    let locked = false;
    // eslint-disable-next-line no-constant-condition
    while (true) {
        try {
            const db = mongoose.connection.db;
            if (db) {
                if (!locked) {
                    const n = await lockOldAccounts(db);
                    locked = true;
                    if (n) logger.info(`Social accounts locked in the database: ${n}`);
                }
                const done = await runShares(db);
                if (done.length) logger.info(`Blog shares sent: ${done.map((d) => `${d.platform} ${d.status}`).join(", ")}`);
            }
        } catch (err: any) {
            logger.error(err);
            captureError({
                error: err,
                source: "processSocialShares.loop",
                domainId: getDomainId(),
            });
        }
        await new Promise((resolve) => setTimeout(resolve, EVERY_MS));
    }
}
