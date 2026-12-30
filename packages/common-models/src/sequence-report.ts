export interface SequenceReportInternal {
    subscribers?: string[];
    unsubscribers?: string[];
    failed?: string[];
}

export interface BroadcastReport {
    lockedAt?: Date;
    sentAt?: Date;
}

export interface SequenceReport {
    broadcast?: BroadcastReport;
    sequence?: SequenceReportInternal;
}
