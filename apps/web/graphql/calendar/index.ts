import { randomBytes } from "node:crypto";
import { GraphQLJSONObject } from "graphql-type-json";
import GQLContext from "@/models/GQLContext";
import UserModel from "@/models/User";
import { checkIfAuthenticated } from "@/lib/graphql";
import { calendarCourseIds, collectEvents } from "@/lib/calendar";
import { myEvents, siteName } from "@/lib/my-events";

const feedUrl = (ctx: GQLContext, token: string) =>
    `${ctx.address}/api/calendar/${token}.ics`;

/** The person's secret calendar link, made the first time it is asked for. */
async function tokenFor(ctx: GQLContext, reset = false): Promise<string> {
    const user: any = ctx.user;
    if (user.calendarToken && !reset) return user.calendarToken;
    const token = randomBytes(24).toString("base64url");
    await (UserModel as any).updateOne(
        { domain: ctx.subdomain._id, userId: user.userId },
        { $set: { calendarToken: token } },
    );
    return token;
}

/** The person's upcoming events and the address of their calendar feed. */
async function getMyCalendar(ctx: GQLContext) {
    checkIfAuthenticated(ctx);
    const events = await collectEvents({
        domain: ctx.subdomain._id,
        courseIds: await calendarCourseIds(ctx.subdomain._id as any, ctx.user),
        siteUrl: ctx.address,
        // The month view also shows what has already happened (a year back).
        since: Date.now() - 366 * 24 * 60 * 60 * 1000,
    });
    // The site's events (for everyone, by invitation, the person's own), each saying where it is from.
    const extra = await myEvents(ctx.subdomain._id as any, ctx.user as any, siteName(ctx.subdomain));
    return {
        feedUrl: feedUrl(ctx, await tokenFor(ctx)),
        events: events
            .concat(extra)
            .map((event) => ({
                ...event,
                start: event.start.toISOString(),
                end: event.end.toISOString(),
            }))
            .sort((a: any, b: any) => a.start.localeCompare(b.start)),
    };
}

async function resetMyCalendarLink(ctx: GQLContext) {
    checkIfAuthenticated(ctx);
    return { feedUrl: feedUrl(ctx, await tokenFor(ctx, true)) };
}

export default {
    queries: {
        getMyCalendar: {
            type: GraphQLJSONObject,
            resolve: (_: any, __: any, ctx: GQLContext) => getMyCalendar(ctx),
        },
    },
    mutations: {
        resetMyCalendarLink: {
            type: GraphQLJSONObject,
            resolve: (_: any, __: any, ctx: GQLContext) =>
                resetMyCalendarLink(ctx),
        },
    },
};
