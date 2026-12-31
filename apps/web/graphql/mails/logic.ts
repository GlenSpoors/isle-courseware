import constants from "@config/constants";
import { promises as fs } from "fs";
import GQLContext from "@models/GQLContext";
import { looksLikeEmail, throttled } from "@/lib/throttle";
import UserModel from "@models/User";
import path from "path";
import { error } from "../../services/logger";
import { createUser, getMembership } from "../users/logic";
import {
    checkIfAuthenticated,
    makeModelTextSearchable,
} from "../../lib/graphql";
import { responses, internal } from "../../config/strings";
import { checkPermission, generateUniqueId } from "@courselit/utils";
import { Constants, Email, Sequence } from "@courselit/common-models";
import type { Event as SequenceEvent } from "@courselit/common-models";
import CourseModel from "@models/Course";
import CommunityModel from "@models/Community";
import SequenceModel from "@models/Sequence";
import {
    addRule,
    areAllEmailIdsValid,
    createTemplateAndSendMail,
    removeRule,
    verifyMandatoryTags,
} from "./helpers";
import MailRequestStatusModel, {
    MailRequestStatus,
} from "@models/MailRequestStatus";
import { getPlans } from "../paymentplans/logic";
import { activateMembership } from "@/app/api/payment/helpers";
import { AdminSequence, InternalCourse, InternalUser } from "@courselit/orm-models";
import { User } from "@courselit/common-models";
import EmailDeliveryModel from "@models/EmailDelivery";
import EmailEventModel from "@models/EmailEvent";
import EmailTemplateModel from "@models/EmailTemplate";
import { defaultEmail } from "./default-email";
import { sanitizeEmail } from "@/lib/sanitize-email";
import { isDuplicateKeyError } from "../pages/helpers";
import { proseMirrorToMarkdown } from "@/lib/prosemirror-to-markdown";
import { loadPost } from "@/graphql/social/logic";

const { permissions } = constants;

const isDateInFuture = (timestamp?: number) =>
    typeof timestamp === "number" && timestamp > Date.now();

type EmailTemplateContent = typeof defaultEmail;

type SystemEmailTemplate = {
    templateId: string;
    title: string;
    content: EmailTemplateContent;
};

async function getSystemTemplateEntries(): Promise<SystemEmailTemplate[]> {
    const templatesDir = await getSystemTemplatesDir();
    const realTemplatesDir = await fs.realpath(templatesDir);
    const filenames = await fs.readdir(templatesDir);

    const templates = filenames
        .filter((filename) => path.extname(filename) === ".json")
        .map(async (filename) => {
            const filePath = path.join(templatesDir, filename);
            const stats = await fs.lstat(filePath);
            if (!stats.isFile() || stats.isSymbolicLink()) {
                throw new Error(`Invalid template file: ${filename}`);
            }

            const realFilePath = await fs.realpath(filePath);
            if (
                realFilePath !== path.join(realTemplatesDir, filename) ||
                !realFilePath.startsWith(`${realTemplatesDir}${path.sep}`)
            ) {
                throw new Error(`Template path escapes directory: ${filename}`);
            }

            const fileContents = await fs.readFile(realFilePath, "utf8");
            return JSON.parse(fileContents) as SystemEmailTemplate;
        });

    return Promise.all(templates);
}

async function getSystemTemplatesDir() {
    const candidates = [
        path.join(process.cwd(), "templates/system-emails"),
        path.join(process.cwd(), "apps/web/templates/system-emails"),
    ];

    for (const candidate of candidates) {
        try {
            await fs.access(candidate);
            return candidate;
        } catch {}
    }

    throw new Error("System email templates directory not found");
}

async function getTemplate({
    templateId,
    ctx,
}: {
    templateId: string;
    ctx: GQLContext;
}) {
    const systemTemplates = await getSystemTemplateEntries();
    const systemTemplate = systemTemplates.find(
        (template) => template.templateId === templateId,
    );

    if (systemTemplate) {
        return systemTemplate;
    }

    return EmailTemplateModel.findOne({
        templateId,
        domain: ctx.subdomain._id,
    });
}

export async function createSubscription(
    name: string,
    email: string,
    ctx: GQLContext,
): Promise<boolean> {
    // A visitor (the sign-up forms): a real-looking address, and only so many an hour.
    if (
        !ctx.user &&
        (!looksLikeEmail(sanitizeEmail(email)) ||
            throttled(`signup:${ctx.ip}`, 5) ||
            throttled("signup:all", 200))
    ) {
        return false;
    }
    name = String(name).slice(0, 100);

    try {
        const sanitizedEmail = sanitizeEmail(email);
        let dbUser: InternalUser | null = await UserModel.findOne({
            email: sanitizedEmail,
            domain: ctx.subdomain._id,
        });

        if (!dbUser) {
            dbUser = await createUser({
                domain: ctx.subdomain!,
                name: name,
                email: sanitizedEmail,
                lead: constants.leadNewsletter,
            });
        }
    } catch (e: any) {
        error(e.message, {
            stack: e.stack,
        });
        return false;
    }

    return true;
}

const defaultEmailContent = {
    ...defaultEmail,
    content: [
        {
            blockType: "text",
            settings: {
                content: "# Your Company Name\n\nThis is some paragraph text.",
                alignment: "left",
                fontSize: "24px",
            },
        },
        {
            blockType: "text",
            settings: {
                content: "{{address}}\n\n[Unsubscribe]({{unsubscribe_link}})",
                alignment: "center",
                fontSize: "12px",
                foregroundColor: "#64748b",
                paddingTop: "0px",
                paddingBottom: "0px",
            },
        },
    ],
};

export async function createSequence(
    ctx: GQLContext,
    type: (typeof Constants.mailTypes)[number],
    templateId: string,
): Promise<(Sequence & { creatorId: string }) | null> {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    try {
        const template = await getTemplate({ templateId, ctx });
        if (!template) {
            throw new Error(responses.item_not_found);
        }

        const emailId = generateUniqueId();
        const sequenceObj: Partial<AdminSequence> = {
            domain: ctx.subdomain._id,
            type,
            status: Constants.sequenceStatus[0],
            title: template.title || internal.default_email_sequence_name,
            creatorId: ctx.user.userId,
            emails: [
                {
                    emailId,
                    content: template.content || defaultEmailContent,
                    subject:
                        template.title ||
                        (type === "broadcast"
                            ? internal.default_email_broadcast_subject
                            : internal.default_email_sequence_subject),
                    delayInMillis: 0,
                    published: false,
                },
            ],
            trigger: {
                type:
                    type === "broadcast"
                        ? Constants.EventType.DATE_OCCURRED
                        : Constants.EventType.PRODUCT_PURCHASED,
            },
            emailsOrder: [emailId],
            filter: {
                aggregator: "or",
                filters: [],
            },
        };
        const sequence = await SequenceModel.create(sequenceObj);
        return sequence;
    } catch (e: any) {
        error(e.message, {
            stack: e.stack,
        });
        throw e;
    }
}

type SequenceWithEntrantsCount = Omit<AdminSequence, "entrants"> & {
    entrantsCount: number;
};
export async function getSequence(
    ctx: GQLContext,
    sequenceId: string,
): Promise<SequenceWithEntrantsCount | null> {
    checkIfAuthenticated(ctx);

    const sequence = (await SequenceModel.findOne({
        sequenceId,
        domain: ctx.subdomain._id,
    }).lean()) as SequenceWithEntrantsCount | null;

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    const result = Object.assign({}, sequence, {
        entrantsCount: (sequence as any)?.entrants?.length || 0,
    });

    return result;
}

export async function updateMail({
    ctx,
    sequenceId,
    title,
    filter,
    templateId,
    content,
    delayInMillis,
}: {
    ctx: GQLContext;
    sequenceId: string;
    filter?: string;
    title?: string;
    templateId?: string;
    content?: string;
    delayInMillis?: number;
}): Promise<AdminSequence | null> {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    const sequence: AdminSequence | null = await SequenceModel.findOne({
        sequenceId,
        domain: ctx.subdomain._id,
    });

    if (!sequence) {
        return null;
    }

    if (broadcastPublished(sequence)) {
        return sequence;
    }

    if (filter) {
        sequence.filter = JSON.parse(filter);
    }
    if (title) {
        sequence.title = title;
        sequence.emails[0].subject = title;
    }
    const firstEmail = sequence.emails[0] as Email & { templateId?: string };
    if (templateId) {
        firstEmail.templateId = templateId;
    }
    if (content) {
        firstEmail.content = JSON.parse(content);
    }
    if (typeof delayInMillis !== "undefined") {
        sequence.emails[0].delayInMillis = delayInMillis;
    }

    await (sequence as any).save();

    return sequence;
}

export async function updateSequence({
    ctx,
    sequenceId,
    title,
    fromName,
    fromEmail,
    triggerType,
    triggerData,
    filter,
    emailsOrder,
}: {
    ctx: GQLContext;
    sequenceId: string;
    filter?: string;
    title?: string;
    fromEmail?: string;
    fromName?: string;
    triggerType?: SequenceEvent;
    triggerData?: string;
    emailsOrder?: string[];
}): Promise<AdminSequence | null> {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    const sequence: AdminSequence | null = await SequenceModel.findOne({
        sequenceId,
        domain: ctx.subdomain._id,
    });

    if (!sequence) {
        return null;
    }

    if (broadcastPublished(sequence)) {
        return sequence;
    }

    if (emailsOrder) {
        if (
            sequence.emails.length !== emailsOrder.length ||
            !areAllEmailIdsValid(emailsOrder, sequence.emails)
        ) {
            throw new Error(responses.invalid_emails_order);
        }
        sequence.emailsOrder = emailsOrder;
    }

    if (filter) {
        sequence.filter = JSON.parse(filter);
    } else {
        sequence.filter = {
            aggregator: "or",
            filters: [],
        };
    }
    if (title) {
        sequence.title = title;
    }
    if (fromEmail) {
        if (!sequence.from) {
            sequence.from = {
                name: "",
            };
        }
        sequence.from.email = fromName;
    }
    if (fromName) {
        if (!sequence.from) {
            sequence.from = {
                name: "",
            };
        }
        sequence.from.name = fromName;
    }
    if (triggerType) {
        if (!sequence.trigger) {
            sequence.trigger = {
                type: triggerType,
            } as unknown as Sequence["trigger"];
        }
        sequence.trigger.type =
            triggerType as unknown as Sequence["trigger"]["type"];
    }
    if (triggerData) {
        if (!sequence.trigger) {
            sequence.trigger = {
                type: Constants.EventType.PRODUCT_PURCHASED,
            };
        }
        sequence.trigger.data = triggerData;
    }

    await (sequence as any).save();

    return sequence;
}

export async function getBroadcasts({
    ctx,
    offset,
    rowsPerPage,
}: {
    ctx: GQLContext;
    offset?: number;
    rowsPerPage?: number;
}): Promise<Pick<Sequence, "sequenceId" | "title" | "emails">[] | null> {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    const searchSequences = makeModelTextSearchable(SequenceModel);
    const broadcasts: Pick<Sequence, "sequenceId" | "title" | "emails">[] =
        await searchSequences(
            {
                query: {
                    domain: ctx.subdomain._id,
                    type: Constants.mailTypes[0] as Sequence["type"],
                },
                offset: offset || 1,
                graphQLContext: ctx,
            },
            {
                itemsPerPage: rowsPerPage || constants.itemsPerPage,
                sortByColumn: "_id",
                sortOrder: -1,
            },
        );

    return broadcasts.map((broadcast) => ({
        sequenceId: broadcast.sequenceId,
        title: broadcast.title,
        emails: broadcast.emails,
    }));
}

export async function getSequenceCount({
    ctx,
    type,
}: {
    ctx: GQLContext;
    type: (typeof Constants.mailTypes)[number];
}): Promise<number> {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    return await SequenceModel.countDocuments({
        domain: ctx.subdomain._id,
        type,
    });
}

export async function getMailRequestStatus(
    ctx: GQLContext,
): Promise<MailRequestStatus | undefined> {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    const status = await MailRequestStatusModel.findOne({
        domain: ctx.subdomain._id,
        userId: ctx.user.userId,
    });

    return status ?? undefined;
}

export async function updateMailRequest(ctx: GQLContext, reason: string) {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    let mailRequestStatus = await MailRequestStatusModel.findOne({
        domain: ctx.subdomain._id,
        userId: ctx.user.userId,
    });

    if (mailRequestStatus) {
        mailRequestStatus.reason = reason;
        await mailRequestStatus.save();
    } else {
        mailRequestStatus = await MailRequestStatusModel.create({
            domain: ctx.subdomain._id,
            userId: ctx.user.userId,
            reason,
        });
    }

    return mailRequestStatus;
}

const broadcastPublished = (sequence: AdminSequence): boolean =>
    sequence.type === "broadcast" &&
    [Constants.sequenceStatus[1], Constants.sequenceStatus[3]].includes(
        sequence.status as
            | (typeof Constants.sequenceStatus)[1]
            | (typeof Constants.sequenceStatus)[3],
    );

export async function startSequence({
    ctx,
    sequenceId,
}: {
    ctx: GQLContext;
    sequenceId: string;
}): Promise<Sequence> {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    const sequence = await SequenceModel.findOne<Sequence>({
        domain: ctx.subdomain._id,
        sequenceId,
    });
    if (!sequence) {
        throw new Error(responses.item_not_found);
    }

    if (
        ![Constants.sequenceStatus[0], Constants.sequenceStatus[2]].includes(
            sequence.status as "draft" | "paused",
        )
    ) {
        throw new Error(responses.sequence_already_started);
    }

    if (!sequence.emails.some((email) => email.published)) {
        throw new Error(responses.no_published_emails);
    }

    if (sequence.type === "sequence") {
        if (!sequence.title || !sequence.trigger || !sequence.from?.name) {
            throw new Error(`${responses.sequence_details_missing}: basics`);
        }
        if (
            [
                Constants.EventType.TAG_ADDED,
                Constants.EventType.TAG_REMOVED,
                Constants.EventType.PRODUCT_PURCHASED,
            ].includes(sequence.trigger.type as any) &&
            !sequence.trigger?.data
        ) {
            throw new Error(`${responses.sequence_details_missing}: trigger`);
        }
    }

    if (sequence.type === "broadcast") {
        // no filter means everyone who is subscribed to updates
        if (!sequence.filter) {
            throw new Error(`${responses.sequence_details_missing}: filter`);
        }
    }

    await addRule({ sequence, ctx });

    sequence.status = Constants.sequenceStatus[1];
    await (sequence as any).save();

    return sequence;
}

export async function pauseSequence({
    ctx,
    sequenceId,
}: {
    ctx: GQLContext;
    sequenceId: string;
}): Promise<Sequence> {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    const sequence = await SequenceModel.findOne({
        domain: ctx.subdomain._id,
        sequenceId,
    });

    if (!sequence) {
        throw new Error(responses.item_not_found);
    }

    if (sequence.status !== Constants.sequenceStatus[1]) {
        throw new Error(responses.sequence_not_active);
    }

    if (
        sequence.type === "broadcast" &&
        (sequence.report?.broadcast?.lockedAt ||
            !isDateInFuture(sequence.emails[0].delayInMillis))
    ) {
        throw new Error(responses.mail_already_sent);
    }

    await removeRule({ sequence, ctx });
    sequence.status = Constants.sequenceStatus[2];
    await (sequence as any).save();

    return sequence;
}

export async function sendCourseOverMail(
    courseId: string,
    email: string,
    ctx: GQLContext,
): Promise<boolean> {
    const course = (await CourseModel.findOne({
        courseId,
        domain: ctx.subdomain._id,
        published: true,
        leadMagnet: true,
    }).lean()) as unknown as InternalCourse;

    if (!course) {
        throw new Error(responses.item_not_found);
    }

    const paymentPlans = await getPlans({
        entityId: course.courseId,
        entityType: Constants.MembershipEntityType.COURSE,
        ctx,
    });

    if (
        paymentPlans.length !== 1 ||
        paymentPlans[0].type !== Constants.PaymentPlanType.FREE
    ) {
        throw new Error(responses.item_not_found);
    }

    // This sends email to any address typed in: only so many an hour, from one visitor, to one address and in all.
    const to = sanitizeEmail(email);
    if (!looksLikeEmail(to)) {
        throw new Error("Please give a working email address.");
    }
    if (
        !ctx.user &&
        (throttled(`free:${ctx.ip}`, 5) ||
            throttled(`free:to:${to}`, 3) ||
            throttled("free:all", 100))
    ) {
        throw new Error("Too many requests just now. Please try again later.");
    }

    let dbUser: InternalUser | null = await UserModel.findOne({
        email,
        domain: ctx.subdomain._id,
    });

    if (!dbUser) {
        dbUser = await createUser({
            domain: ctx.subdomain!,
            email: email,
            lead: constants.leadDownload,
            subscribedToUpdates: true,
        });
    }

    const membership = await getMembership({
        domainId: ctx.subdomain._id,
        userId: dbUser!.userId,
        entityType: Constants.MembershipEntityType.COURSE,
        entityId: course.courseId,
        planId: paymentPlans[0].planId,
    });

    await activateMembership(ctx.subdomain!, membership, paymentPlans[0]);

    if (course.lessons.length === 0) {
        return true;
    }

    await createTemplateAndSendMail({ course, ctx, user: dbUser! });
    return true;
}

export async function deleteMailFromSequence({
    ctx,
    sequenceId,
    emailId,
}: {
    ctx: GQLContext;
    sequenceId: string;
    emailId: string;
}): Promise<AdminSequence | null> {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    const sequence = (await SequenceModel.findOne({
        sequenceId,
        domain: ctx.subdomain._id,
    })) as AdminSequence | null;

    if (!sequence) {
        throw new Error(responses.item_not_found);
    }

    if (sequence.type === "broadcast") {
        throw new Error(responses.action_not_allowed);
    }

    if (sequence.emails.length === 1) {
        throw new Error(responses.cannot_delete_last_email);
    }

    sequence.emails = sequence.emails.filter(
        (email) => email.emailId !== emailId,
    );
    sequence.emailsOrder = sequence.emailsOrder.filter(
        (existingEmailId) => existingEmailId !== emailId,
    );

    await (sequence as any).save();

    return sequence;
}

export async function addMailToSequence(
    ctx: GQLContext,
    sequenceId: string,
    templateId: string,
): Promise<AdminSequence | null> {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    const sequence = (await SequenceModel.findOne({
        sequenceId,
        domain: ctx.subdomain._id,
    })) as AdminSequence | null;

    if (!sequence) {
        throw new Error(responses.item_not_found);
    }

    if (sequence.type === "broadcast") {
        throw new Error(responses.action_not_allowed);
    }

    const template = await getTemplate({ templateId, ctx });
    if (!template) {
        throw new Error(responses.item_not_found);
    }

    const emailId = generateUniqueId();
    const oneDayInMillis = +(
        process.env.SEQUENCE_DELAY_BETWEEN_MAILS || 86400000
    );
    const email = {
        emailId,
        content: template.content || defaultEmailContent,
        subject: template.title || internal.default_email_sequence_subject,
        delayInMillis: oneDayInMillis,
    };

    sequence.emails.push(email);
    sequence.emailsOrder.push(emailId);

    await (sequence as any).save();

    return sequence;
}

export async function updateMailInSequence({
    ctx,
    sequenceId,
    emailId,
    subject,
    content,
    // previewText,
    delayInMillis,
    actionType,
    actionData,
    templateId,
    published,
}: {
    ctx: GQLContext;
    sequenceId: string;
    emailId: string;
    subject?: string;
    content?: string;
    // previewText?: string;
    delayInMillis?: number;
    actionType?: (typeof Constants.emailActionTypes)[number];
    actionData?: Record<string, unknown>;
    templateId?: string;
    published?: boolean;
}): Promise<AdminSequence | null> {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    const sequence: AdminSequence | null = await SequenceModel.findOne({
        sequenceId,
        domain: ctx.subdomain._id,
    });

    if (!sequence) {
        return null;
    }

    if (broadcastPublished(sequence)) {
        return sequence;
    }

    const email = sequence.emails.find(
        (email: Email) => email.emailId === emailId,
    );

    if (!email) {
        throw new Error(responses.item_not_found);
    }

    if (subject) {
        email.subject = subject;
    }
    if (content) {
        email.content = JSON.parse(content);
    }
    if (typeof delayInMillis === "number") {
        email.delayInMillis = delayInMillis;
    }
    if (typeof published === "boolean") {
        email.published = published;
    }
    if (actionType) {
        if (!email.action) {
            email.action = {};
        }
        email.action.type = actionType;
    }
    if (actionData) {
        if (!email.action) {
            email.action = {};
        }
        email.action.data = actionData;
    }

    verifyMandatoryTags(email.content?.content || []);

    await (sequence as any).save();

    return sequence;
}

export async function getSequences({
    ctx,
    type,
    offset = 1,
    itemsPerPage,
}: {
    ctx: GQLContext;
    type: (typeof Constants.mailTypes)[number];
    offset: number;
    itemsPerPage?: number;
}): Promise<SequenceWithEntrantsCount[]> {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    if ((itemsPerPage && itemsPerPage < 1) || offset < 1) {
        throw new Error(responses.invalid_input);
    }

    const PaginatedSequenceModel = makeModelTextSearchable(SequenceModel);
    const query = {
        domain: ctx.subdomain._id,
        type,
    };
    const sequences = await PaginatedSequenceModel(
        {
            query,
            offset,
            graphQLContext: ctx,
        },
        {
            itemsPerPage: itemsPerPage || constants.itemsPerPage,
            sortByColumn: "updatedAt",
            sortOrder: -1,
        },
    );

    return sequences.map((sequence) => ({
        ...sequence,
        entrantsCount: sequence.entrants?.length || 0,
    }));
}

export async function getEmailSentCount({
    ctx,
    sequenceId,
}: {
    ctx: GQLContext;
    sequenceId: string;
}): Promise<number> {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    const sequence = await SequenceModel.findOne({
        domain: ctx.subdomain._id,
        sequenceId,
    });

    if (!sequence) {
        throw new Error(responses.item_not_found);
    }

    const emailCount = await EmailDeliveryModel.countDocuments({
        domain: ctx.subdomain._id,
        sequenceId,
    });

    return emailCount;
}

export async function getSequenceOpenRate({
    ctx,
    sequenceId,
}: {
    ctx: GQLContext;
    sequenceId: string;
}): Promise<number | null> {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    // Nothing is recorded, so there is no rate to give.
    if (process.env.EMAIL_TRACKING === "off") return null;

    const sequence = await SequenceModel.findOne({
        domain: ctx.subdomain._id,
        sequenceId,
    });

    if (!sequence) {
        throw new Error(responses.item_not_found);
    }

    const openEvents = await EmailEventModel.aggregate([
        {
            $match: {
                domain: ctx.subdomain._id,
                sequenceId,
                action: Constants.EmailEventAction.OPEN,
            },
        },
        {
            $group: {
                _id: {
                    // sequenceId: "$sequenceId",
                    userId: "$userId",
                },
                count: { $sum: 1 },
            },
        },
    ]);

    const uniqueOpenersCount = openEvents.length;

    const uniqueRecipientsCount = await EmailDeliveryModel.distinct("userId", {
        domain: ctx.subdomain._id,
        sequenceId,
    });

    return (uniqueOpenersCount / uniqueRecipientsCount.length) * 100 || 0;
}

export async function getSequenceClickThroughRate({
    ctx,
    sequenceId,
}: {
    ctx: GQLContext;
    sequenceId: string;
}): Promise<number | null> {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    // Nothing is recorded, so there is no rate to give.
    if (process.env.EMAIL_TRACKING === "off") return null;

    const sequence = await SequenceModel.findOne({
        domain: ctx.subdomain._id,
        sequenceId,
    });

    if (!sequence) {
        throw new Error(responses.item_not_found);
    }

    const clickEvents = await EmailEventModel.aggregate([
        {
            $match: {
                domain: ctx.subdomain._id,
                sequenceId,
                action: Constants.EmailEventAction.CLICK,
            },
        },
        {
            $group: {
                _id: {
                    userId: "$userId",
                },
                count: { $sum: 1 },
            },
        },
    ]);

    const uniqueClickerCount = clickEvents.length;

    const uniqueRecipientsCount = await EmailDeliveryModel.distinct("userId", {
        domain: ctx.subdomain._id,
        sequenceId,
    });

    return (uniqueClickerCount / uniqueRecipientsCount.length) * 100 || 0;
}

export async function getSubscribers({
    ctx,
    sequenceId,
    page = 1,
    limit = 10,
}: {
    ctx: GQLContext;
    sequenceId: string;
    page?: number;
    limit?: number;
}): Promise<InternalUser[]> {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    const sequence = await SequenceModel.findOne({
        domain: ctx.subdomain._id,
        sequenceId,
    });

    if (!sequence) {
        throw new Error(responses.item_not_found);
    }

    const skip = (page - 1) * limit;

    const subscribers = await UserModel.find({
        domain: ctx.subdomain._id,
        userId: { $in: sequence.entrants },
    })
        .skip(skip)
        .limit(limit);

    return subscribers;
}

export async function getSubscribersCount({
    ctx,
    sequenceId,
}: {
    ctx: GQLContext;
    sequenceId: string;
}): Promise<number> {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    const sequence = await SequenceModel.findOne({
        domain: ctx.subdomain._id,
        sequenceId,
    });

    if (!sequence) {
        throw new Error(responses.item_not_found);
    }

    const count = await UserModel.countDocuments({
        domain: ctx.subdomain._id,
        userId: { $in: sequence.entrants },
    });

    return count;
}

export async function createEmailTemplate({
    templateId,
    context,
}: {
    templateId: string;
    context: GQLContext;
}) {
    checkIfAuthenticated(context);

    if (!checkPermission(context.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    const sourceTemplate = await getTemplate({
        templateId,
        ctx: context,
    });
    if (!sourceTemplate) {
        throw new Error(responses.item_not_found);
    }

    const uniqueTitle = await getUniqueEmailTemplateTitle(
        context.subdomain._id,
        sourceTemplate.title,
    );
    const newTemplateId = generateUniqueId();

    const template = new EmailTemplateModel({
        domain: context.subdomain._id,
        templateId: newTemplateId,
        title: uniqueTitle,
        creatorId: context.user.userId,
        content: sourceTemplate.content || defaultEmailContent,
    });

    try {
        await template.save();
    } catch (err: any) {
        if (isDuplicateKeyError(err)) {
            throw new Error(responses.email_template_already_exists);
        }

        throw err;
    }

    return template;
}

async function getUniqueEmailTemplateTitle(
    domainId: string | { toString(): string },
    baseTitle: string,
) {
    const existingTemplates = await EmailTemplateModel.find({
        domain: domainId,
        title: {
            $regex: new RegExp(
                `^${escapeRegExp(baseTitle)}(?:\\s(\\d+))?$`,
                "i",
            ),
        },
    })
        .select("title")
        .lean();

    const titles = new Set(existingTemplates.map((template) => template.title));

    if (!titles.has(baseTitle)) {
        return baseTitle;
    }

    let suffix = 2;

    while (titles.has(`${baseTitle} ${suffix}`)) {
        suffix += 1;
    }

    return `${baseTitle} ${suffix}`;
}

function escapeRegExp(value: string) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function updateEmailTemplate({
    templateId,
    title,
    content,
    context,
}: {
    templateId: string;
    title?: string;
    content?: string;
    context: GQLContext;
}) {
    checkIfAuthenticated(context);

    if (!checkPermission(context.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    const template = await EmailTemplateModel.findOne({
        templateId,
        domain: context.subdomain._id,
    });

    if (!template) {
        throw new Error(responses.item_not_found);
    }

    if (title) {
        const existingTemplate = await EmailTemplateModel.findOne({
            domain: context.subdomain._id,
            title,
            templateId: { $ne: templateId },
        })
            .select("_id")
            .lean();
        if (existingTemplate) {
            throw new Error(responses.email_template_already_exists);
        }
        template.title = title;
    }

    if (content) {
        template.content = JSON.parse(content);
    }

    try {
        await template.save();
    } catch (err: any) {
        if (isDuplicateKeyError(err)) {
            throw new Error(responses.email_template_already_exists);
        }

        throw err;
    }

    return template;
}

export async function deleteEmailTemplate({
    templateId,
    context,
}: {
    templateId: string;
    context: GQLContext;
}) {
    checkIfAuthenticated(context);

    if (!checkPermission(context.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    await EmailTemplateModel.deleteOne({
        templateId,
        domain: context.subdomain._id,
    });

    return true;
}

export async function getEmailTemplate({
    templateId,
    context,
}: {
    templateId: string;
    context: GQLContext;
}) {
    checkIfAuthenticated(context);

    if (!checkPermission(context.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    const template = await EmailTemplateModel.findOne({
        templateId,
        domain: context.subdomain._id,
    });

    return template;
}

export async function getEmailTemplates({ context }: { context: GQLContext }) {
    checkIfAuthenticated(context);

    if (!checkPermission(context.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    const templates = await EmailTemplateModel.find({
        domain: context.subdomain._id,
    }).sort({ createdAt: -1, _id: -1 });

    return templates;
}

export async function getSystemEmailTemplates({
    context,
}: {
    context: GQLContext;
}) {
    checkIfAuthenticated(context);

    if (!checkPermission(context.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    const templates = await getSystemTemplateEntries();

    return templates;
}

/** The filter for the people a limited post is for; null when it goes to everyone subscribed. */
async function readersFilter(ctx: GQLContext, post: { audience?: string; audienceGroups?: string[] }) {
    if (post.audience === "members") return { name: "member", condition: "Is a member", value: "dummy-value" };
    if (post.audience !== "group") return null;
    const groups = await CommunityModel
        .find({ domain: ctx.subdomain._id, communityId: { $in: Array.from(post.audienceGroups || []) }, deleted: false }, { communityId: 1, name: 1 })
        .lean();
    if (!groups.length) throw new Error("Choose who can read this post first: no group is ticked.");
    return { name: "community", condition: "Member of", value: groups.map((g) => g.communityId).join(" | "), valueLabel: groups.map((g) => g.name).join(", ") };
}

/**
 * "Email this post": makes a DRAFT broadcast from a blog post. The post's own words are
 * carried over exactly (headings, paragraphs, lists, links, pictures); nothing is reworded.
 * The owner still picks who gets it and sends it from the broadcast screen.
 */
export async function createBroadcastFromPost(
    ctx: GQLContext,
    courseId: string,
): Promise<(Sequence & { creatorId: string }) | null> {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }

    const post = (await CourseModel.findOne({
        courseId,
        domain: ctx.subdomain._id,
        type: Constants.CourseType.BLOG,
    }).lean()) as any;
    if (!post) {
        throw new Error(responses.item_not_found);
    }

    return createBroadcastDraft(ctx, {
        title: post.title,
        markdown: proseMirrorToMarkdown(post.description),
        url: `${ctx.address}/blog/${post.slug}/${post.courseId}`,
        // A post for members or for groups is emailed to them; anything else to everyone who is subscribed.
        only: await readersFilter(ctx, post),
    });
}

/**
 * The blog post's Publish tab: "Email the brand's contacts". A DRAFT broadcast in the shape of a Substack
 * notification (the brands, the post's title, its picture, the owner's few words and a "Read the post" button: never
 * the whole post), addressed to everyone connected to any of the chosen brands (the "brand" filter: each person once,
 * however many of the brands they are connected to, and only those subscribed to emails). A post for members goes only
 * to members among them. The owner checks and sends it from the broadcast screen.
 */
export async function createBrandPostEmail(
    ctx: GQLContext,
    { courseId, brands, subject, intro, button }: { courseId: string; brands: string[]; subject: string; intro: string; button?: string },
): Promise<(Sequence & { creatorId: string }) | null> {
    checkIfAuthenticated(ctx);
    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }
    const chosen = Array.from(new Set((brands || []).map((b) => String(b).trim()).filter(Boolean))).slice(0, 20);
    if (!chosen.length) throw new Error("Tick at least one brand");
    const { course, preview } = await loadPost(courseId, ctx);
    if (!course.published || course.privacy !== "public") {
        throw new Error("Publish the post and list it first: the email links to it.");
    }
    const title = String(subject || "").trim().slice(0, 200) || preview.title;
    const words = String(intro || "").trim().slice(0, 3000);
    const only = await readersFilter(ctx, course as any);
    const names = chosen.length > 1 ? `${chosen.slice(0, -1).join(", ")} and ${chosen[chosen.length - 1]}` : chosen[0];

    const sequence = await createSequence(ctx, "broadcast", "system-5");
    if (!sequence) return null;
    const email = (sequence as any).emails[0];
    const base = email.content.content as any[];
    const footer = base[base.length - 1];
    const bodyBlock = base[0];
    const text = (content: string, extra: Record<string, any> = {}) => ({
        ...bodyBlock,
        id: generateUniqueId(),
        settings: { ...bodyBlock.settings, content, ...extra },
    });
    const blocks: any[] = [
        text(`New post from **${names}**`, { fontSize: "13px" }),
        text(`# ${preview.title}`),
    ];
    if (preview.imageUrl) {
        blocks.push({
            id: generateUniqueId(),
            blockType: "image",
            settings: { src: preview.imageUrl, alt: preview.title, alignment: "center", width: "100%", maxWidth: "100%", paddingTop: "8px", paddingBottom: "8px" },
        });
    }
    if (words) blocks.push(text(words, { fontSize: "16px" }));
    blocks.push({
        id: generateUniqueId(),
        blockType: "link",
        settings: {
            text: String(button || "").trim().slice(0, 60) || "Read the post",
            url: preview.link,
            alignment: "left",
            isButton: true,
            paddingTop: "12px",
            paddingBottom: "16px",
        },
    });
    blocks.push(footer);
    email.content.content = blocks;
    email.subject = title;
    (sequence as any).title = title;
    const brandFilter = { name: "brand", condition: "Has a product of", value: chosen.join(" | "), valueLabel: names };
    (sequence as any).filter =
        only
            ? { aggregator: "and", filters: [brandFilter, only] }
            : { aggregator: "or", filters: [brandFilter] };
    (sequence as any).markModified?.("emails");
    await (sequence as any).save();
    return sequence;
}

/**
 * A DRAFT broadcast holding exactly this text (nothing reworded), a link to read it online and
 * the required address / unsubscribe footer. Used by "Email this post".
 */
export async function createBroadcastDraft(
    ctx: GQLContext,
    {
        title,
        markdown,
        url,
        only,
    }: { title: string; markdown: string; url?: string; only?: { name: string; condition: string; value: string; valueLabel?: string } | null },
): Promise<(Sequence & { creatorId: string }) | null> {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageUsers])) {
        throw new Error(responses.action_not_allowed);
    }
    if (!markdown.trim()) {
        throw new Error(
            "This post has no text yet. Write it and press Save on the Details tab first.",
        );
    }

    const sequence = await createSequence(ctx, "broadcast", "system-5");
    if (!sequence) return null;

    const email = (sequence as any).emails[0];
    const base = email.content.content as any[];
    const footer = base[base.length - 1];
    const bodyBlock = base[0];

    const blocks: any[] = [
        {
            ...bodyBlock,
            settings: {
                ...bodyBlock.settings,
                content: `# ${title}

${markdown}`,
            },
        },
    ];
    if (url) {
        blocks.push({
            blockType: "link",
            settings: {
                text: "Read it on the website",
                url,
                alignment: "left",
                isButton: false,
                fontSize: "14px",
                textDecoration: "underline",
                paddingTop: "10px",
                paddingBottom: "10px",
            },
        });
    }
    blocks.push(footer);
    email.content.content = blocks;
    email.subject = title;
    (sequence as any).title = title;
    if (only) {
        // The same choices as on the broadcast screen (see the "member" and "community" filters).
        (sequence as any).filter = { aggregator: "or", filters: [only] };
    }
    (sequence as any).markModified?.("emails");
    await (sequence as any).save();
    return sequence;
}
