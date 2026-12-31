import {
    Constants,
    Membership,
    UserFilterWithAggregator,
} from "@courselit/common-models";
import mongoose from "mongoose";

type EmailCondition = {
    email:
        | string
        | { $regex: string; $options: string }
        | { $not: { $regex: string; $options: string } };
};

type ProductCondition = {
    userId:
        | { $in: mongoose.Types.ObjectId[] }
        | { $not: { $in: mongoose.Types.ObjectId[] } };
};

type SubscriptionCondition = {
    subscribedToUpdates: boolean;
};

type PermissionCondition = {
    permissions: { $in: string[] } | { $nin: string[] };
};

type DateCondition = {
    $lt?: Date;
    $gte?: Date;
};

type LastActiveCondition = {
    updatedAt: DateCondition;
};

type SignedUpCondition = {
    createdAt: DateCondition;
};

type TagCondition = {
    tags: string | { $not: { $regex: string } };
};

type DBCondition =
    | EmailCondition
    | ProductCondition
    | SubscriptionCondition
    | PermissionCondition
    | LastActiveCondition
    | SignedUpCondition
    | TagCondition;

const exactly = (s: string) => ({
    $regex: `^${s.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
    $options: "i",
});

/** The userIds of people connected to a brand (see the "brand" filter). */
export async function brandContacts(
    domain: mongoose.Types.ObjectId,
    brand: string,
    membershipModel: typeof mongoose.Model<Membership>,
): Promise<string[]> {
    if (!brand.trim()) return [];
    const db = (membershipModel as any).db;
    const courseIds = (
        await db
            .collection("courses")
            .find({ domain, brand: exactly(brand) }, { projection: { courseId: 1 } })
            .toArray()
    ).map((c: any) => c.courseId);
    const includes = { $or: [{ "includes.all": true }, { "includes.brands": exactly(brand) }] };
    const communityIds = (
        await db
            .collection("communities")
            .find({ domain, deleted: { $ne: true }, ...includes }, { projection: { communityId: 1 } })
            .toArray()
    ).map((c: any) => c.communityId);
    const planIds = (
        await db
            .collection("paymentplans")
            .find({ domain, entityType: Constants.MembershipEntityType.COMMUNITY, ...includes }, { projection: { planId: 1 } })
            .toArray()
    ).map((p: any) => p.planId);
    const memberships = await membershipModel.find(
        {
            domain,
            $or: [
                { entityType: Constants.MembershipEntityType.COURSE, entityId: { $in: courseIds } },
                {
                    entityType: Constants.MembershipEntityType.COMMUNITY,
                    status: Constants.MembershipStatus.ACTIVE,
                    $or: [{ entityId: { $in: communityIds } }, { paymentPlanId: { $in: planIds } }],
                },
            ],
        },
        { userId: 1 },
    );
    return Array.from(new Set(memberships.map((m: any) => String(m.userId))));
}

export async function convertFiltersToDBConditions({
    domain,
    filter,
    membershipModel,
}: {
    domain: mongoose.Types.ObjectId;
    filter: UserFilterWithAggregator;
    membershipModel: typeof mongoose.Model<Membership>;
}): Promise<
    | {
          $and: DBCondition[];
      }
    | {
          $or: DBCondition[];
      }
    | Record<string, unknown>
> {
    const { aggregator = "or", filters } = filter;
    const dbFilters: DBCondition[] = [];

    for (const filter of filters) {
        const { name, condition, value } = filter;
        if (name === "email") {
            const emailCondition: EmailCondition = { email: "" };
            if (condition === "Is exactly") {
                emailCondition.email = value as string;
            }
            if (condition === "Contains") {
                emailCondition.email = {
                    $regex: value as string,
                    $options: "i",
                };
            }
            if (condition === "Does not contain") {
                emailCondition.email = {
                    $not: { $regex: value as string, $options: "i" },
                };
            }
            dbFilters.push(emailCondition);
        }
        if (name === "product") {
            const productCondition: ProductCondition = {
                userId: { $in: [] },
            };
            const memberships = await membershipModel.find(
                {
                    domain,
                    entityType: Constants.MembershipEntityType.COURSE,
                    entityId: value,
                },
                {
                    userId: 1,
                },
            );
            if (condition === "Has") {
                productCondition.userId = {
                    $in: memberships.map((m) => m.userId),
                };
            }
            if (condition === "Does not have") {
                productCondition.userId = {
                    $not: { $in: memberships.map((m) => m.userId) },
                };
            }
            dbFilters.push(productCondition);
        }
        if (name === "community") {
            const productCondition: ProductCondition = {
                userId: { $in: [] },
            };
            const memberships = await membershipModel.find(
                {
                    domain,
                    entityType: Constants.MembershipEntityType.COMMUNITY,
                    // One community, or several as "id | id". Someone whose membership has ended is not a member.
                    entityId: { $in: String(value).split(" | ") },
                    status: Constants.MembershipStatus.ACTIVE,
                },
                {
                    userId: 1,
                },
            );
            if (condition === "Member of") {
                productCondition.userId = {
                    $in: memberships.map((m) => m.userId),
                };
            }
            if (condition === "Not a member of") {
                productCondition.userId = {
                    $not: { $in: memberships.map((m) => m.userId) },
                };
            }
            dbFilters.push(productCondition);
        }
        if (name === "member") {
            // anyone with an active membership of any product, plan or community
            const memberships = await membershipModel.find(
                { domain, status: Constants.MembershipStatus.ACTIVE },
                { userId: 1 },
            );
            const ids = memberships.map((m) => m.userId);
            dbFilters.push({
                userId:
                    condition === "Is not a member"
                        ? { $not: { $in: ids } }
                        : { $in: ids },
            });
        }
        if (name === "brand") {
            // People connected to a brand: they have (or had) one of its products, or an active membership that includes
            // the whole brand or everything. Several brand filters joined by "or" reach each person once.
            // One filter may name several brands ("A | B"): anyone connected to any of them.
            const ids = Array.from(
                new Set(
                    (
                        await Promise.all(
                            String(value || "")
                                .split(" | ")
                                .map((b) => brandContacts(domain, b, membershipModel)),
                        )
                    ).reduce((all, some) => all.concat(some), [] as string[]),
                ),
            );
            dbFilters.push({
                userId:
                    condition === "Has no product of"
                        ? { $not: { $in: ids } }
                        : { $in: ids },
            } as any);
        }
        if (name === "subscription") {
            const subscriptionCondition: SubscriptionCondition = {
                subscribedToUpdates: false,
            };
            if (condition === "Subscribed") {
                subscriptionCondition.subscribedToUpdates = true;
            }
            if (condition === "Not subscribed") {
                subscriptionCondition.subscribedToUpdates = false;
            }
            dbFilters.push(subscriptionCondition);
        }
        if (name === "permission") {
            const permissionCondition: PermissionCondition = {
                permissions: { $in: [] },
            };
            if (condition === "Has") {
                permissionCondition.permissions = { $in: [value as string] };
            }
            if (condition === "Does not have") {
                permissionCondition.permissions = { $nin: [value as string] };
            }
            dbFilters.push(permissionCondition);
        }
        if (name === "lastActive") {
            const lastActiveCondition: LastActiveCondition = {
                updatedAt: {},
            };
            const dateWithoutTime = new Date(value as string);
            dateWithoutTime.setUTCHours(0, 0, 0, 0);
            if (condition === "On") {
                const nextDateWithoutTime = new Date(
                    dateWithoutTime.getTime() + 1000 * 60 * 60 * 24,
                );
                lastActiveCondition.updatedAt = {
                    $lt: nextDateWithoutTime,
                    $gte: dateWithoutTime,
                };
            }
            if (condition === "Before") {
                lastActiveCondition.updatedAt = { $lt: dateWithoutTime };
            }
            if (condition === "After") {
                lastActiveCondition.updatedAt = { $gte: dateWithoutTime };
            }
            dbFilters.push(lastActiveCondition);
        }
        if (name === "signedUp") {
            const signedUpCondition: SignedUpCondition = {
                createdAt: {},
            };
            const dateWithoutTime = new Date(value as string);
            dateWithoutTime.setUTCHours(0, 0, 0, 0);
            if (condition === "On") {
                const nextDateWithoutTime = new Date(
                    dateWithoutTime.getTime() + 1000 * 60 * 60 * 24,
                );
                signedUpCondition.createdAt = {
                    $lt: nextDateWithoutTime,
                    $gte: dateWithoutTime,
                };
            }
            if (condition === "Before") {
                signedUpCondition.createdAt = { $lt: dateWithoutTime };
            }
            if (condition === "After") {
                signedUpCondition.createdAt = { $gte: dateWithoutTime };
            }
            dbFilters.push(signedUpCondition);
        }
        if (name === "tag") {
            const tagCondition: TagCondition = { tags: "" };
            if (condition === "Has") {
                tagCondition.tags = value as string;
            }
            if (condition === "Does not have") {
                tagCondition.tags = {
                    $not: { $regex: value as string },
                };
            }
            dbFilters.push(tagCondition);
        }
    }

    return dbFilters.length ? { [`$${aggregator}`]: dbFilters } : {};
}
