import { connectToDatabase } from "./db";
import { processDrip } from "./domain/process-drip";
import { processOngoingSequences } from "./domain/process-ongoing-sequences";
import { processRules } from "./domain/process-rules";
import { processReminders } from "./domain/process-reminders";
import { processPrintingNotices } from "./domain/process-printing-notices";
import { processRecordSeals } from "./domain/process-record-seals";
import { processSocialShares } from "./domain/process-social-shares";
import { captureError, getDomainId } from "./observability/posthog";
import { logger } from "./logger";

export async function startEmailAutomation() {
    try {
        await connectToDatabase();
    } catch (err: any) {
        logger.error(err);
        captureError({
            error: err,
            source: "startEmailAutomation.bootstrap",
            domainId: getDomainId(),
        });
        throw err;
    }

    processOngoingSequences().catch((err) => {
        logger.error(err);
        captureError({
            error: err,
            source: "processOngoingSequences.loop",
            domainId: getDomainId(),
        });
    });
    processRules().catch((err) => {
        logger.error(err);
        captureError({
            error: err,
            source: "processRules.loop",
            domainId: getDomainId(),
        });
    });
    processDrip().catch((err) => {
        logger.error(err);
        captureError({
            error: err,
            source: "processDrip.loop",
            domainId: getDomainId(),
        });
    });
    processReminders().catch((err) => {
        logger.error(err);
        captureError({
            error: err,
            source: "processReminders.loop",
            domainId: getDomainId(),
        });
    });
    processRecordSeals().catch((err) => {
        logger.error(err);
        captureError({
            error: err,
            source: "processRecordSeals.loop",
            domainId: getDomainId(),
        });
    });
    processSocialShares().catch((err) => {
        logger.error(err);
        captureError({
            error: err,
            source: "processSocialShares.loop",
            domainId: getDomainId(),
        });
    });
    processPrintingNotices().catch((err) => {
        logger.error(err);
        captureError({
            error: err,
            source: "processPrintingNotices.loop",
            domainId: getDomainId(),
        });
    });
}
