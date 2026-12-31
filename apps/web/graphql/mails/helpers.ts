import RuleModel from "@models/Rule";
import { Email, Rule, Sequence, User } from "@courselit/common-models";
import {
    brandedEmail,
    emailButton,
    escapeHtml,
    getEmailFrom,
} from "@courselit/utils";
import GQLContext from "@models/GQLContext";
import mongoose from "mongoose";
import SearchData from "./models/search-data";
import DownloadLinkModel from "@models/DownloadLink";
import { responses } from "@config/strings";
import { addMailJob } from "@/services/queue";
import type { EmailBlock } from "@courselit/email-editor";
import UserModel from "@models/User";
import { InternalCourse } from "@courselit/orm-models";

export function areAllEmailIdsValid(
    emailsOrder: string[],
    emails: Partial<Email>[],
) {
    return emailsOrder.every((emailId) =>
        emails.some((email) => email.emailId === emailId),
    );
}

export async function addRule({
    sequence,
    ctx,
}: {
    sequence: Sequence;
    ctx: GQLContext;
}) {
    const rule: Partial<Rule> & { domain: mongoose.Types.ObjectId } = {
        domain: ctx.subdomain._id,
        event: sequence.trigger.type,
        sequenceId: sequence.sequenceId,
    };

    if (sequence.type === "broadcast") {
        rule.eventDateInMillis = sequence.emails[0].delayInMillis;
    } else {
        rule.eventData = sequence.trigger.data;
    }

    await RuleModel.create(rule);
}

export async function removeRule({
    sequence,
    ctx,
}: {
    sequence: Sequence;
    ctx: GQLContext;
}) {
    await RuleModel.deleteMany({
        domain: ctx.subdomain._id,
        // event: sequence.trigger.type,
        sequenceId: sequence.sequenceId,
    });
}

export const buildQueryFromSearchData = (
    domain: mongoose.Types.ObjectId,
    searchData: SearchData = {},
    creatorId?: string,
) => {
    const query: Record<string, unknown> = { domain };
    // if (searchData.creatorId) {
    //     query.creatorId = searchData.creatorId;
    // }
    if (searchData.searchText) query.$text = { $search: searchData.searchText };

    return query;
};

export async function createTemplateAndSendMail({
    course,
    ctx,
    user,
}: {
    course: InternalCourse;
    ctx: GQLContext;
    user: Pick<User, "userId" | "email">;
}) {
    const downloadLink = await DownloadLinkModel.create({
        domain: ctx.subdomain!._id,
        courseId: course.courseId,
        userId: user.userId,
    });

    const creator = await UserModel.findOne({
        domain: ctx.subdomain._id,
        userId: course.creatorId,
    }).select("name");

    const emailBody = brandedEmail({
        siteTitle: ctx.subdomain.settings?.title || ctx.subdomain.name || "",
        siteUrl: ctx.address,
        bodyHtml: `<p style="margin:0 0 12px">Thank you for signing up for <strong>${escapeHtml(course.title)}</strong>.</p>
${emailButton(`${ctx.address}/api/download/${downloadLink.token}`, "Download now")}
<p style="margin:0 0 12px">Best,<br>${escapeHtml(creator?.name || ctx.subdomain.settings?.title || "")}</p>
<p style="margin:0">To see all of your content, <a href="${escapeHtml(`${ctx.address}/login`)}" style="color:#2c6b66">sign in</a>.</p>`,
    });

    await addMailJob({
        to: [user.email],
        subject: `Thank you for signing up for ${course.title}`,
        body: emailBody,
        from: getEmailFrom({
            name: ctx.subdomain?.settings?.title || ctx.subdomain.name,
            email: process.env.EMAIL_FROM || "",
        }),
    });
}

export function verifyMandatoryTags(emailContent: EmailBlock[]) {
    const unsubscribeRegex = /{{\s*unsubscribe_link\s*}}/;
    const addressRegex = /{{\s*address\s*}}/;

    const hasUnsubscribeLink = emailContent.some(
        (block) =>
            block.settings &&
            JSON.stringify(block.settings).match(unsubscribeRegex),
    );
    const hasAddress = emailContent.some(
        (block) =>
            block.settings &&
            JSON.stringify(block.settings).match(addressRegex),
    );

    if (!hasUnsubscribeLink || !hasAddress) {
        throw new Error(responses.mandatory_tags_missing);
    }
}
