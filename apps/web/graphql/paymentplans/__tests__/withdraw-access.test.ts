/**
 * @jest-environment node
 */
import { Constants } from "@courselit/common-models";
import mongoose from "mongoose";
import DomainModel from "@models/Domain";
import UserModel from "@models/User";
import CourseModel from "@models/Course";
import MembershipModel from "@models/Membership";
import PaymentPlanModel from "@models/PaymentPlan";
import { endIncludedAccess } from "@/lib/tier-access";
import { activateMembership } from "@/app/api/payment/helpers";

jest.mock("@/services/queue");

const COURSE = Constants.MembershipEntityType.COURSE;
const COMMUNITY = Constants.MembershipEntityType.COMMUNITY;
const { ACTIVE, EXPIRED } = Constants.MembershipStatus;
const suffix = new mongoose.Types.ObjectId().toString();
const courseId = `course-${suffix}`;

describe("Access ends with what paid for it", () => {
    let domain: any;
    let user: any;
    let made = 0;

    const purchases = async () => {
        const u: any = await UserModel.findById(user._id).lean();
        return {
            now: u.purchases.map((p: any) => p.courseId),
            ended: (u.endedPurchases || []).map((p: any) => p.courseId),
            kept: u,
        };
    };
    const membership = (data: Record<string, unknown>) =>
        MembershipModel.create({
            domain: domain._id,
            userId: user.userId,
            // (ids are mocked in tests, and a membership's must be its own)
            membershipId: `m-${suffix}-${made++}`,
            sessionId: "session",
            paymentPlanId: "own-plan",
            entityId: courseId,
            entityType: COURSE,
            status: ACTIVE,
            ...data,
        });

    beforeAll(async () => {
        domain = await DomainModel.create({
            name: `access-${suffix}`,
            email: `owner-${suffix}@example.com`,
        });
        await CourseModel.create({
            domain: domain._id,
            courseId,
            title: "A course",
            creatorId: "creator",
            type: "course",
            privacy: "public",
            costType: "paid",
            cost: 10,
            slug: `a-course-${suffix}`,
            published: true,
        });
    });

    beforeEach(async () => {
        await MembershipModel.deleteMany({ domain: domain._id });
        await PaymentPlanModel.deleteMany({ domain: domain._id });
        await UserModel.deleteMany({ domain: domain._id });
        user = await UserModel.create({
            domain: domain._id,
            email: `buyer-${suffix}@example.com`,
            userId: `buyer-${suffix}`,
            unsubscribeToken: `token-${suffix}`,
            purchases: [
                { courseId, completedLessons: ["l1"], accessibleGroups: [] },
            ],
        });
    });

    afterAll(async () => {
        await MembershipModel.deleteMany({ domain: domain._id });
        await PaymentPlanModel.deleteMany({ domain: domain._id });
        await UserModel.deleteMany({ domain: domain._id });
        await CourseModel.deleteMany({ domain: domain._id });
        await DomainModel.deleteOne({ _id: domain._id });
    });

    it("takes a product back when its membership ends, keeping the progress aside", async () => {
        const m = await membership({ status: EXPIRED });

        await endIncludedAccess(domain._id, m);

        const after = await purchases();
        expect(after.now).toEqual([]);
        expect(after.ended).toEqual([courseId]);
        expect(after.kept.endedPurchases[0].completedLessons).toEqual(["l1"]);
    });

    it("leaves the product when another active membership of it remains", async () => {
        const m = await membership({ status: EXPIRED });
        await membership({ status: ACTIVE });

        await endIncludedAccess(domain._id, m);

        expect((await purchases()).now).toEqual([courseId]);
    });

    it("leaves the product when a membership still being paid for includes it", async () => {
        const m = await membership({ status: EXPIRED });
        await PaymentPlanModel.create({
            domain: domain._id,
            planId: "club-plan",
            userId: "creator",
            entityId: "club",
            entityType: COMMUNITY,
            name: "Club",
            type: "subscription",
            subscriptionMonthlyAmount: 5,
            includedProducts: [courseId],
        });
        await membership({
            entityId: "club",
            entityType: COMMUNITY,
            paymentPlanId: "club-plan",
        });

        await endIncludedAccess(domain._id, m);

        expect((await purchases()).now).toEqual([courseId]);
        expect(
            await MembershipModel.countDocuments({
                domain: domain._id,
                entityId: courseId,
                status: ACTIVE,
                isIncludedInPlan: true,
            }),
        ).toBe(1);
    });

    it("takes included products back when the membership that gave them ends", async () => {
        const club = await membership({
            entityId: "club",
            entityType: COMMUNITY,
            paymentPlanId: "club-plan",
            status: EXPIRED,
        });
        await membership({
            paymentPlanId: "club-plan",
            isIncludedInPlan: true,
        });

        await endIncludedAccess(domain._id, club);

        const after = await purchases();
        expect(after.now).toEqual([]);
        expect(after.ended).toEqual([courseId]);
    });

    it("gives the progress back when the product is bought again", async () => {
        const m: any = await membership({ status: EXPIRED });
        await endIncludedAccess(domain._id, m);

        await activateMembership(domain, m, {
            planId: "own-plan",
            type: "free",
        } as any);

        const after = await purchases();
        expect(after.now).toEqual([courseId]);
        expect(after.ended).toEqual([]);
        expect(after.kept.purchases[0].completedLessons).toEqual(["l1"]);
    });
});
