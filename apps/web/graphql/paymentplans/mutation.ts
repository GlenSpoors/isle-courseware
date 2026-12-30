import {
    GraphQLFloat,
    GraphQLInt,
    GraphQLList,
    GraphQLNonNull,
    GraphQLString,
} from "graphql";
import types from "./types";
import {
    applyPlanTemplate,
    archivePaymentPlan,
    archivePlanTemplate,
    changeDefaultPlan,
    createPlan,
    createPlanTemplate,
    saveAsPlanTemplate,
    updatePlan,
    updatePlanTemplate,
} from "./logic";
import {
    MembershipEntityType,
    PaymentPlanType,
} from "@courselit/common-models";
import userTypes from "../users/types";

const mutations = {
    createPlan: {
        type: types.paymentPlan,
        args: {
            name: { type: new GraphQLNonNull(GraphQLString) },
            type: { type: new GraphQLNonNull(types.paymentPlanType) },
            entityId: { type: new GraphQLNonNull(GraphQLString) },
            entityType: {
                type: new GraphQLNonNull(userTypes.membershipEntityType),
            },
            oneTimeAmount: { type: GraphQLFloat },
            emiAmount: { type: GraphQLFloat },
            emiTotalInstallments: { type: GraphQLInt },
            subscriptionMonthlyAmount: { type: GraphQLFloat },
            subscriptionYearlyAmount: { type: GraphQLFloat },
            description: { type: GraphQLString },
            includedProducts: { type: new GraphQLList(GraphQLString) },
        },
        resolve: async (
            _: any,
            {
                name,
                type,
                oneTimeAmount,
                emiAmount,
                emiTotalInstallments,
                subscriptionMonthlyAmount,
                subscriptionYearlyAmount,
                entityId,
                entityType,
                description,
                includedProducts,
            }: {
                name: string;
                type: PaymentPlanType;
                oneTimeAmount?: number;
                emiAmount?: number;
                emiTotalInstallments?: number;
                subscriptionMonthlyAmount?: number;
                subscriptionYearlyAmount?: number;
                entityId: string;
                entityType: MembershipEntityType;
                description?: string;
                includedProducts?: string[];
            },
            ctx: any,
        ) =>
            createPlan({
                name,
                type,
                oneTimeAmount,
                emiAmount,
                emiTotalInstallments,
                subscriptionMonthlyAmount,
                subscriptionYearlyAmount,
                entityId,
                entityType,
                description,
                ctx,
                includedProducts,
            }),
    },
    updatePlan: {
        type: types.paymentPlan,
        args: {
            planId: { type: new GraphQLNonNull(GraphQLString) },
            name: { type: GraphQLString },
            type: { type: types.paymentPlanType },
            oneTimeAmount: { type: GraphQLFloat },
            emiAmount: { type: GraphQLFloat },
            emiTotalInstallments: { type: GraphQLInt },
            subscriptionMonthlyAmount: { type: GraphQLFloat },
            subscriptionYearlyAmount: { type: GraphQLFloat },
            description: { type: GraphQLString },
            includedProducts: { type: new GraphQLList(GraphQLString) },
        },
        resolve: async (
            _: any,
            {
                planId,
                name,
                type,
                oneTimeAmount,
                emiAmount,
                emiTotalInstallments,
                subscriptionMonthlyAmount,
                subscriptionYearlyAmount,
                description,
                includedProducts,
            }: {
                planId: string;
                type?: PaymentPlanType;
                name?: string;
                oneTimeAmount?: number;
                emiAmount?: number;
                emiTotalInstallments?: number;
                subscriptionMonthlyAmount?: number;
                subscriptionYearlyAmount?: number;
                description?: string;
                includedProducts?: string[];
            },
            ctx: any,
        ) =>
            updatePlan({
                planId,
                name,
                type,
                oneTimeAmount,
                emiAmount,
                emiTotalInstallments,
                subscriptionMonthlyAmount,
                subscriptionYearlyAmount,
                description,
                ctx,
                includedProducts,
            }),
    },
    archivePlan: {
        type: types.paymentPlan,
        args: {
            planId: { type: new GraphQLNonNull(GraphQLString) },
        },
        resolve: async (_: any, { planId }: { planId: string }, ctx: any) =>
            archivePaymentPlan({ planId, ctx }),
    },
    saveAsPlanTemplate: {
        type: types.paymentPlan,
        args: { planId: { type: new GraphQLNonNull(GraphQLString) } },
        resolve: async (_: any, { planId }: { planId: string }, ctx: any) =>
            saveAsPlanTemplate({ planId, ctx }),
    },
    applyPlanTemplate: {
        type: types.paymentPlan,
        args: {
            templateId: { type: new GraphQLNonNull(GraphQLString) },
            entityId: { type: new GraphQLNonNull(GraphQLString) },
            entityType: {
                type: new GraphQLNonNull(userTypes.membershipEntityType),
            },
        },
        resolve: async (
            _: any,
            {
                templateId,
                entityId,
                entityType,
            }: {
                templateId: string;
                entityId: string;
                entityType: MembershipEntityType;
            },
            ctx: any,
        ) => applyPlanTemplate({ templateId, entityId, entityType, ctx }),
    },
    createPlanTemplate: {
        type: types.paymentPlan,
        args: {
            name: { type: new GraphQLNonNull(GraphQLString) },
            type: { type: new GraphQLNonNull(types.paymentPlanType) },
            oneTimeAmount: { type: GraphQLFloat },
            emiAmount: { type: GraphQLFloat },
            emiTotalInstallments: { type: GraphQLInt },
            subscriptionMonthlyAmount: { type: GraphQLFloat },
            subscriptionYearlyAmount: { type: GraphQLFloat },
            description: { type: GraphQLString },
            brands: { type: new GraphQLList(GraphQLString) },
            productIds: { type: new GraphQLList(GraphQLString) },
        },
        resolve: async (_: any, fields: any, ctx: any) =>
            createPlanTemplate({ fields, ctx }),
    },
    updatePlanTemplate: {
        type: types.paymentPlan,
        args: {
            templateId: { type: new GraphQLNonNull(GraphQLString) },
            name: { type: GraphQLString },
            type: { type: types.paymentPlanType },
            oneTimeAmount: { type: GraphQLFloat },
            emiAmount: { type: GraphQLFloat },
            emiTotalInstallments: { type: GraphQLInt },
            subscriptionMonthlyAmount: { type: GraphQLFloat },
            subscriptionYearlyAmount: { type: GraphQLFloat },
            description: { type: GraphQLString },
            brands: { type: new GraphQLList(GraphQLString) },
            productIds: { type: new GraphQLList(GraphQLString) },
        },
        resolve: async (_: any, { templateId, ...fields }: any, ctx: any) =>
            updatePlanTemplate({ templateId, fields, ctx }),
    },
    archivePlanTemplate: {
        type: types.paymentPlan,
        args: { templateId: { type: new GraphQLNonNull(GraphQLString) } },
        resolve: async (
            _: any,
            { templateId }: { templateId: string },
            ctx: any,
        ) => archivePlanTemplate({ templateId, ctx }),
    },
    changeDefaultPlan: {
        type: types.paymentPlan,
        args: {
            planId: { type: new GraphQLNonNull(GraphQLString) },
            entityId: { type: new GraphQLNonNull(GraphQLString) },
            entityType: {
                type: new GraphQLNonNull(userTypes.membershipEntityType),
            },
        },
        resolve: async (
            _: any,
            {
                planId,
                entityId,
                entityType,
            }: {
                planId: string;
                entityId: string;
                entityType: MembershipEntityType;
            },
            ctx: any,
        ) => changeDefaultPlan({ planId, entityId, entityType, ctx }),
    },
};

export default mutations;
