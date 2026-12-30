/** The Records page: the two switches, and looking through what was agreed to and opened. For the people who run the site. */
import { GraphQLBoolean, GraphQLInt, GraphQLString } from "graphql";
import { GraphQLJSONObject } from "graphql-type-json";
import mongoose from "mongoose";
import {
    dayRecords,
    sealText,
    SEALS,
    verifyRecords,
} from "@courselit/common-logic";
import GQLContext from "@/models/GQLContext";
import ProtectionSettingModel from "@/models/ProtectionSetting";
import TermsVersionModel from "@/models/TermsVersion";
import TermsAcceptanceModel from "@/models/TermsAcceptance";
import AccessRecordModel from "@/models/AccessRecord";
import CopyModel from "@/models/Copy";
import { hasFinisher } from "@/lib/copies/finisher";
import { DEFAULT_TICK_WORDING, getProtection } from "@/lib/protection";
import { currentVersion } from "@/lib/terms";
import { checkIfAuthenticated } from "@/lib/graphql";
import { checkPermission } from "@courselit/utils";
import constants from "@/config/constants";

const { permissions } = constants;
const PAGE = 50;
// A whole export (the page saves it as a spreadsheet file).
const MOST = 20000;

const assertManager = (ctx: GQLContext) => {
    checkIfAuthenticated(ctx);
    if (!checkPermission(ctx.user.permissions, [permissions.manageSettings])) {
        throw new Error("You are not allowed to do this");
    }
};

async function getProtectionPage(ctx: GQLContext) {
    assertManager(ctx);
    const domain = ctx.subdomain._id as unknown as mongoose.Types.ObjectId;
    const settings = await getProtection(domain);
    const pages: Record<string, any> = {};
    for (const kind of ["terms", "privacy"] as const) {
        const now = await currentVersion(domain, kind);
        pages[kind] = now
            ? {
                  versionId: now.versionId,
                  // Wording still to be filled in, written [like this].
                  unfinished: /\[[^\]]*\]/.test(now.text),
              }
            : null;
    }
    const versions: any[] = await TermsVersionModel.find({ domain })
        .sort({ firstSeenAt: -1 })
        .limit(50)
        .lean();
    const accepted: any[] = await TermsAcceptanceModel.aggregate([
        { $match: { domain } },
        { $group: { _id: "$termsVersion", people: { $addToSet: "$userId" } } },
    ]);
    const people = new Map(accepted.map((a) => [a._id, a.people.length]));
    const seals: any[] = await mongoose.connection
        .db!.collection(SEALS)
        .find({ domain }, { projection: { "timestamp.token": 0 } })
        .sort({ day: -1 })
        .toArray();
    return {
        ...settings,
        usualWording: DEFAULT_TICK_WORDING,
        canFinish: hasFinisher(),
        terms: pages.terms,
        privacy: pages.privacy,
        versions: versions.map((v) => ({
            kind: v.kind,
            versionId: v.versionId,
            firstSeenAt: v.firstSeenAt,
            people: v.kind === "terms" ? (people.get(v.versionId) ?? 0) : null,
        })),
        sealedDays: seals.length,
        unstamped: seals.filter((s) => !s.timestamp).length,
        days: seals.slice(0, 31).map((s) => ({
            day: s.day,
            access: s.access.count,
            acceptance: s.acceptance.count,
            stampedBy: s.timestamp?.server ?? "",
            accessDeleted: !!s.accessDeletedAt,
        })),
    };
}

async function saveProtection(
    ctx: GQLContext,
    askTerms: boolean,
    tickWording: string,
    recordAccess: boolean,
    keepMonths: number,
    markCopies: boolean,
) {
    assertManager(ctx);
    const domain = ctx.subdomain._id as unknown as mongoose.Types.ObjectId;
    if (!(keepMonths >= 0 && keepMonths <= 1200)) {
        throw new Error("Give the months as a number from 0 (keep all).");
    }
    if (askTerms && !(await currentVersion(domain, "terms"))) {
        throw new Error("Publish a Terms page with its words first.");
    }
    if (markCopies && !hasFinisher() && !(await getProtection(domain)).markCopies) {
        throw new Error("This site has no program that makes personal copies (FINISH_PROGRAM).");
    }
    const wording = tickWording.trim().slice(0, 500);
    await ProtectionSettingModel.updateOne(
        { domain },
        {
            $set: {
                askTerms,
                tickWording: wording === DEFAULT_TICK_WORDING ? "" : wording,
                recordAccess,
                keepMonths,
                markCopies,
            },
        },
        { upsert: true },
    );
    return getProtection(domain);
}

const literal = (text: string) =>
    text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Access records, terms acceptances or personal copies, newest first, by person, product, file, address or code. */
async function getRecords(
    ctx: GQLContext,
    which: string,
    search: string,
    userId: string,
    page: number,
    all: boolean,
) {
    assertManager(ctx);
    const domain = ctx.subdomain._id as unknown as mongoose.Types.ObjectId;
    const acceptance = which === "acceptance";
    const copies = which === "copy";
    const model: any = copies
        ? CopyModel
        : acceptance
          ? TermsAcceptanceModel
          : AccessRecordModel;
    const query: Record<string, unknown> = { domain };
    if (userId) query.userId = userId;
    const words = search.trim().slice(0, 100);
    if (words) {
        const match = new RegExp(literal(words), "i");
        query.$or = (
            copies
                ? ["email", "name", "item", "file", "code", "orderNo"]
                : ["email", "item", "file", "ip"]
        ).map((field) => ({ [field]: match }));
    }
    const total = await model.countDocuments(query);
    const rows: any[] = await model
        .find(query)
        .sort({ at: -1 })
        .skip(all ? 0 : Math.max(0, page) * PAGE)
        .limit(all ? MOST : PAGE)
        .lean();
    return {
        total,
        pageSize: PAGE,
        rows: rows.map((r) => ({
            at: new Date(r.at).toISOString(),
            userId: r.userId,
            email: r.email,
            kind: acceptance ? r.context : r.kind,
            item: r.item,
            file: r.file ?? "",
            ip: r.ip ?? "",
            userAgent: r.userAgent ?? "",
            name: r.name ?? "",
            code: r.code ?? "",
            orderNo: r.orderNo ?? "",
            problem: r.problem ?? "",
            times: r.times ?? 0,
            termsVersion: r.termsVersion ?? "",
            privacyVersion: r.privacyVersion ?? "",
            wording: r.wording ?? "",
        })),
    };
}

async function getTermsText(ctx: GQLContext, versionId: string) {
    assertManager(ctx);
    const version: any = await TermsVersionModel.findOne({
        domain: ctx.subdomain._id,
        versionId,
    }).lean();
    if (!version) throw new Error("That version is not kept.");
    return { kind: version.kind, versionId, text: version.text };
}

/** Everything needed to show, outside this program, that one day's records are as they were when time-stamped. */
async function getDayProof(ctx: GQLContext, day: string) {
    assertManager(ctx);
    const db = mongoose.connection.db!;
    const domain = ctx.subdomain._id;
    const seal: any = await db.collection(SEALS).findOne({ domain, day });
    if (!seal) throw new Error("That day has not been sealed.");
    const access = seal.accessDeletedAt
        ? { text: "" }
        : await dayRecords(db, domain, "access", day);
    const acceptance = await dayRecords(db, domain, "acceptance", day);
    return {
        day,
        seal: sealText(seal),
        hash: seal.hash,
        access: access.text,
        acceptance: acceptance.text,
        timestamp: seal.timestamp?.token ?? "",
        stampedBy: seal.timestamp?.server ?? "",
    };
}

async function checkRecords(ctx: GQLContext) {
    assertManager(ctx);
    return verifyRecords(mongoose.connection.db, ctx.subdomain._id);
}

export default {
    queries: {
        getProtectionPage: {
            type: GraphQLJSONObject,
            resolve: (_: any, __: any, ctx: GQLContext) =>
                getProtectionPage(ctx),
        },
        getRecords: {
            type: GraphQLJSONObject,
            args: {
                which: { type: GraphQLString },
                search: { type: GraphQLString },
                userId: { type: GraphQLString },
                page: { type: GraphQLInt },
                all: { type: GraphQLBoolean },
            },
            resolve: (_: any, a: any, ctx: GQLContext) =>
                getRecords(
                    ctx,
                    a.which || "access",
                    a.search || "",
                    a.userId || "",
                    a.page || 0,
                    !!a.all,
                ),
        },
        getTermsText: {
            type: GraphQLJSONObject,
            args: { versionId: { type: GraphQLString } },
            resolve: (_: any, a: any, ctx: GQLContext) =>
                getTermsText(ctx, String(a.versionId ?? "")),
        },
        getDayProof: {
            type: GraphQLJSONObject,
            args: { day: { type: GraphQLString } },
            resolve: (_: any, a: any, ctx: GQLContext) =>
                getDayProof(ctx, String(a.day ?? "")),
        },
        checkRecords: {
            type: GraphQLJSONObject,
            resolve: (_: any, __: any, ctx: GQLContext) => checkRecords(ctx),
        },
    },
    mutations: {
        saveProtection: {
            type: GraphQLJSONObject,
            args: {
                askTerms: { type: GraphQLBoolean },
                tickWording: { type: GraphQLString },
                recordAccess: { type: GraphQLBoolean },
                keepMonths: { type: GraphQLInt },
                markCopies: { type: GraphQLBoolean },
            },
            resolve: (_: any, a: any, ctx: GQLContext) =>
                saveProtection(
                    ctx,
                    !!a.askTerms,
                    String(a.tickWording ?? ""),
                    !!a.recordAccess,
                    a.keepMonths ?? 0,
                    !!a.markCopies,
                ),
        },
    },
};
