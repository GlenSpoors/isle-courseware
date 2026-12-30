import { randomBytes } from "node:crypto";
import { GraphQLBoolean, GraphQLList, GraphQLNonNull, GraphQLString } from "graphql";
import { GraphQLJSONObject } from "graphql-type-json";
import { UIConstants } from "@courselit/common-models";
import { checkPermission } from "@courselit/utils";
import GQLContext from "@/models/GQLContext";
import SiteEventModel from "@/models/SiteEvent";
import { checkIfAuthenticated } from "@/lib/graphql";
import { responses } from "@/config/strings";
import { cleanEvent, presentOwnEvent } from "@/lib/site-events";

/**
 * Events on the Calendar page. The people who manage settings make events for everyone, for invited people, or for
 * themselves; everyone else signed in makes events only they see ("personal"). Nobody else ever sees, edits or deletes a
 * person's personal events, the site's managers included.
 */
const isManager = (ctx: GQLContext) =>
    checkPermission(ctx.user.permissions, [UIConstants.permissions.manageSettings]);

/** The events this person may edit. */
const editable = (ctx: GQLContext) =>
    isManager(ctx)
        ? { domain: ctx.subdomain._id, $or: [{ visibility: { $ne: "personal" } }, { ownerId: ctx.user.userId }] }
        : { domain: ctx.subdomain._id, visibility: "personal", ownerId: ctx.user.userId };

const present = (ctx: GQLContext) => (e: any) => ({ ...presentOwnEvent(e), mine: !!e.ownerId && e.ownerId === ctx.user.userId });

export default {
    queries: {
        // The events this person may edit, drafts too (managers: all but other people's personal events).
        getSiteEvents: {
            type: new GraphQLList(GraphQLJSONObject),
            resolve: async (_: any, __: any, ctx: GQLContext) => {
                checkIfAuthenticated(ctx);
                const rows: any[] = await (SiteEventModel as any).find(editable(ctx)).sort({ start: -1 }).lean();
                return rows.map(present(ctx));
            },
        },
        // Whether this person makes events for everyone (the form shows "Who sees it") or only their own.
        canManageSiteEvents: {
            type: GraphQLBoolean,
            resolve: (_: any, __: any, ctx: GQLContext) => {
                checkIfAuthenticated(ctx);
                return isManager(ctx);
            },
        },
    },
    mutations: {
        saveSiteEvent: {
            type: GraphQLJSONObject,
            args: { event: { type: new GraphQLNonNull(GraphQLJSONObject) } },
            resolve: async (_: any, { event }: { event: any }, ctx: GQLContext) => {
                checkIfAuthenticated(ctx);
                const data = cleanEvent(event);
                if (!isManager(ctx)) {
                    data.visibility = "personal";
                    data.invites = [];
                }
                const id = typeof event.id === "string" && event.id ? event.id : "";
                if (id) {
                    const found = await (SiteEventModel as any)
                        .findOneAndUpdate({ ...editable(ctx), eventId: id }, { $set: data }, { returnDocument: "after" })
                        .lean();
                    if (!found) throw new Error(responses.item_not_found);
                    return present(ctx)(found);
                }
                const created = await (SiteEventModel as any).create({
                    ...data,
                    domain: ctx.subdomain._id,
                    eventId: randomBytes(6).toString("hex"),
                    ownerId: ctx.user.userId,
                });
                return present(ctx)(created.toObject());
            },
        },
        deleteSiteEvent: {
            type: GraphQLBoolean,
            args: { id: { type: new GraphQLNonNull(GraphQLString) } },
            resolve: async (_: any, { id }: { id: string }, ctx: GQLContext) => {
                checkIfAuthenticated(ctx);
                const r = await (SiteEventModel as any).deleteOne({ ...editable(ctx), eventId: id });
                if (!r.deletedCount) throw new Error(responses.item_not_found);
                return true;
            },
        },
    },
};
