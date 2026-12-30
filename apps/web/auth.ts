import { APIError, betterAuth } from "better-auth";
import { createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { customSession, emailOTP, twoFactor } from "better-auth/plugins";
import { MongoClient } from "mongodb";
import { InternalUser } from "@courselit/orm-models";
import { generateUniqueId, getEmailFrom } from "@courselit/utils";
import { addMailJob } from "@/services/queue";
import { brandedEmail } from "@/lib/email-brand";
import { addressOf, signInChanged } from "@/lib/account-mail";
import { responses } from "@/config/strings";
import { mongodbAdapter } from "@/ba-multitenant-adapter";
import { getBackendAddress } from "./app/actions";
import { sso } from "@better-auth/sso";
import constants from "@/config/constants";
import { finalizeUserCreation } from "./graphql/users/logic";
import { sanitizeEmail } from "./lib/sanitize-email";
import DomainModel, { Domain } from "@models/Domain";
import UserModel from "@models/User";
import { als } from "./async-local-storage";
import { noteSignIn } from "./lib/access-records";
import { blocked as guardBlocked, isDisposable } from "./lib/spam-guard";

const client = new MongoClient(
    process.env.DB_CONNECTION_STRING || "mongodb://localhost:27017",
);
const db = client.db();

const toDomainId = (value: unknown) => {
    if (typeof value === "string" && value) {
        return value;
    }

    if (
        value &&
        typeof value === "object" &&
        "toString" in value &&
        typeof value.toString === "function"
    ) {
        const serialized = value.toString();
        return serialized ? serialized : undefined;
    }

    return undefined;
};

const getAuthDomain = async ({
    user,
    ctx,
}: {
    user?: Record<string, unknown>;
    ctx?: { headers?: Headers };
}): Promise<Domain> => {
    const domainId =
        toDomainId(user?.domain) ||
        ctx?.headers?.get("domainId") ||
        als.getStore()?.get("domainId");
    const domainName =
        ctx?.headers?.get("domain") || als.getStore()?.get("domain");

    const domain = (domainId
        ? await DomainModel.findById(domainId).lean()
        : await DomainModel.findOne<Domain>({
              name: domainName,
          }).lean()) as unknown as Domain;

    if (!domain) {
        throw new APIError("NOT_FOUND", {
            message: "Domain not found",
        });
    }

    return domain;
};

const getSessionUserId = async (
    user: Partial<InternalUser> & { id?: string },
) => {
    if (user.userId) {
        return user.userId;
    }

    if (!user.id) {
        return undefined;
    }

    const authUser = await UserModel.findOne({ _id: user.id })
        .select("userId")
        .lean();

    return (authUser as { userId?: string } | null)?.userId;
};

const getSessionConfig = () => {
    if (process.env.SESSION_COOKIE_CACHE_MAX_AGE) {
        const configuredMaxAge = parseInt(
            process.env.SESSION_COOKIE_CACHE_MAX_AGE,
        );

        if (configuredMaxAge > 0) {
            return {
                cookieCache: {
                    enabled: true,
                    maxAge: configuredMaxAge * 60,
                },
            };
        }
    }

    return {
        cookieCache: {
            enabled: true,
            maxAge: 5 * 60, // 5 minutes
        },
    };
};

// Signed in for 90 days, renewed as the person keeps visiting. "Keep me signed in" unticked: until the browser closes,
// and a day at most.
const DAY = 24 * 60 * 60;
export const KEEP_SIGNED_IN_SECONDS = 90 * DAY;
export const MIN_PASSWORD_LENGTH = 10;

// Two-step sign-in : optional for everyone, on the profile page. After the emailed code or the password,
// a code from an authenticator app (or one of ten single-use backup codes); "Trust this device" skips it there for 30 days.
// Better Auth's two-factor plugin guards password sign-in only, so its own challenge is also run after the emailed-code
// sign-in (TWO_STEP_AFTER_CODE). Google and single sign-on people use that provider's own two-step.
export const TWO_STEP_FRESH_MS = 60 * 60 * 1000;
const TWO_STEP_CHANGES = new Set([
    "/two-factor/enable",
    "/two-factor/disable",
    "/two-factor/generate-backup-codes",
]);
// Changes to two-step sign-in that the person is emailed about once they have gone through (hooks below).
const TWO_STEP_TOLD: Record<string, string> = {
    "/two-factor/verify-totp": "Two-step sign-in was turned on",
    "/two-factor/disable": "Two-step sign-in was turned off",
    "/two-factor/generate-backup-codes": "New backup codes were made for two-step sign-in (the old ones no longer work)",
};
const changing = new WeakMap<object, { email: string; name?: string }>(); // this request → whose sign-in it changes
const makeTwoStep = () => {
    const plugin = twoFactor({
        allowPasswordless: true,
        trustDeviceMaxAge: 30 * DAY,
        backupCodeOptions: { amount: 10, length: 10 },
    });
    const afterCode = {
        id: "two-step-after-email-code",
        hooks: {
            after: [
                {
                    matcher: (context: { path?: string }) =>
                        context.path === "/sign-in/email-otp",
                    handler: (plugin as any).hooks.after[0].handler,
                },
            ],
        },
    };
    return [plugin, afterCode];
};

const createAuthConfig = (baseURL = ""): any => ({
    appName: "CourseLit",
    secret: process.env.AUTH_SECRET,
    ...(baseURL ? { baseURL } : {}),
    user: {
        // `input: false` on every one: without it the sign-in library lets anyone signed in set these on their own account
        // (POST /api/auth/update-user), including `permissions` and `purchases`. They are set by our own code only.
        additionalFields: {
            userId: {
                type: "string",
                required: false,
                input: false,
            },
            active: {
                type: "boolean",
                required: false,
                input: false,
            },
            purchases: {
                type: "json",
                required: false,
                input: false,
            },
            permissions: {
                type: "string[]",
                required: false,
                input: false,
            },
            lead: {
                type: "string",
                required: false,
                input: false,
            },
            subscribedToUpdates: {
                type: "boolean",
                required: false,
                input: false,
            },
            tags: {
                type: "string[]",
                required: false,
                input: false,
            },
            unsubscribeToken: {
                type: "string",
                required: false,
                input: false,
            },
        },
    },
    account: {
        storeStateStrategy: "cookie",
        accountLinking: {
            enabled: true,
            trustedProviders: ["sso", "google"],
        },
    },
    advanced: {
        cookiePrefix: "courselit",
        cookies: {
            relay_state: {
                attributes: {
                    sameSite: "none",
                    secure: true,
                },
            },
        },
    },
    database: mongodbAdapter(db, {
        client,
        usePlural: true,
        // Enable transactions by default; set DB_TRANSACTIONS=false to opt out.
        transaction:
            process.env.DB_TRANSACTIONS === undefined
                ? true
                : process.env.DB_TRANSACTIONS.toLowerCase() !== "false",
    }),
    plugins: [
        emailOTP({
            overrideDefaultEmailVerification: true,
            storeOTP: "hashed",
            async sendVerificationOTP({ email, otp, type }, ctx) {
                // The spam guard: a blocked address, domain or internet address gets no code (and is not told so).
                // (A throwaway address is refused before this, in hooks.before.)
                const guardDomain = await DomainModel.findOne<Domain>({ name: ctx!.headers?.get("domain") });
                if (guardDomain) {
                    const ip = (ctx!.headers?.get("x-forwarded-for") || "").split(",")[0].trim();
                    if (await guardBlocked(guardDomain._id as any, email, ip)) return;
                }
                const siteTitle =
                    ctx!.headers?.get("domaintitle") ||
                    ctx!.headers?.get("domain") ||
                    "";
                const emailBody = brandedEmail({
                    siteTitle,
                    bodyHtml: `<p style="margin:0 0 8px">Your verification code is</p>
<p style="margin:0 0 16px;font-size:28px;font-weight:bold;letter-spacing:4px">${otp}</p>
<p style="margin:0"><strong>Important:</strong> do not share this email with anyone. Anyone with this code can sign in to your account.</p>`,
                });

                await addMailJob({
                    to: [email],
                    subject: `${responses.sign_in_mail_prefix} ${ctx!.headers?.get("host")}`,
                    body: emailBody,
                    from: getEmailFrom({
                        name:
                            ctx!.headers?.get("domaintitle") ||
                            ctx!.headers?.get("domain") ||
                            "",
                        email: process.env.EMAIL_FROM || "",
                    }),
                });
            },
        }),
        customSession(async ({ user, session }, ctx) => {
            return {
                user: {
                    ...user,
                    userId: await getSessionUserId(
                        user as Partial<InternalUser> & { id?: string },
                    ),
                },
                session: {
                    ...session,
                    domainId: ctx.headers?.get("domainId"),
                },
            };
        }),
        ...makeTwoStep(),
        sso({
            // Providers are set up on the dashboard only. Left open, any signed-in account could add its own.
            providersLimit: 0,
            saml: {
                enableInResponseToValidation: true,
                requestTTL: 10 * 60 * 1000, // 10 minutes
                clockSkew: 5 * 60 * 1000, // 5 minutes
                requireTimestamps: true,
            },
            fields: {
                domain: "domain_string",
            },
        }),
    ],
    databaseHooks: {
        session: {
            create: {
                // Sign-ins go in the access records.
                after: async (session, ctx) => {
                    await noteSignIn(session, ctx?.headers);
                },
            },
        },
        user: {
            create: {
                before: async (user) => {
                    return {
                        data: {
                            email: sanitizeEmail(user.email),
                            active: true,
                            userId: generateUniqueId(),
                            purchases: [],
                            permissions: [
                                constants.permissions.enrollInCourse,
                                constants.permissions.manageMedia,
                            ],
                            lead: constants.leadWebsite,
                            subscribedToUpdates: true,
                            tags: [],
                            unsubscribeToken: generateUniqueId(),
                        },
                    };
                },
                after: async (user, ctx) => {
                    const domain = await getAuthDomain({
                        user: user as Record<string, unknown>,
                        ctx,
                    });
                    await finalizeUserCreation(
                        user as InternalUser,
                        domain._id.toString(),
                    );
                },
            },
        },
    },
    trustedOrigins: async (request?: Request) => {
        // Better Auth may invoke this during initialization/auth.api calls without a request.
        if (!request) {
            return [];
        }

        const origins: string[] = [
            await getBackendAddress(request.headers),
            "https://accounts.google.com",
            "https://oauth2.googleapis.com",
            "https://openidconnect.googleapis.com",
            "https://www.googleapis.com",
        ];
        if (request.headers.get("ssotrusteddomain")) {
            origins.push(request.headers.get("ssotrusteddomain")!);
        }
        return origins;
    },
    // A password is optional and never creates an account: people join with an emailed code, which also stands in for
    // "forgotten password" (sign in with a code, then set a new one on the profile page).
    emailAndPassword: {
        enabled: true,
        disableSignUp: true,
        minPasswordLength: MIN_PASSWORD_LENGTH,
        maxPasswordLength: 128,
    },
    hooks: {
        // The spam guard: a throwaway email address may not make a new account (people who already have one still sign in).
        before: createAuthMiddleware(async (ctx) => {
            // Two-step: turning it on or off, or making new backup codes, needs the password (Better Auth checks it) or,
            // for people without one, a sign-in made in the last hour, so a computer left signed in can't be locked to
            // someone else's phone.
            if (TWO_STEP_TOLD[ctx.path]) {
                const session = await getSessionFromCtx(ctx, { disableCookieCache: true }).catch(() => null);
                // A code typed while signed in, with two-step not on yet, is the end of setting it up; otherwise it is a sign-in.
                if (session && (ctx.path !== "/two-factor/verify-totp" || !(session.user as any).twoFactorEnabled)) changing.set(ctx.context, session.user);
            }
            if (TWO_STEP_CHANGES.has(ctx.path)) {
                // The browser's short-lived copy of a sign-in is not enough here: it outlives being signed out by a few minutes.
                const session = await getSessionFromCtx(ctx, { disableCookieCache: true });
                if (!session) throw new APIError("UNAUTHORIZED", { message: "Sign in first." });
                const accounts = await ctx.context.internalAdapter.findAccounts(session.user.id);
                const hasPassword = accounts.some((a: any) => a.providerId === "credential" && a.password);
                const fresh = Date.now() - new Date(session.session.createdAt).getTime() < TWO_STEP_FRESH_MS;
                if (!hasPassword && !fresh) {
                    throw new APIError("FORBIDDEN", {
                        message: "For safety, log out and sign in again with an emailed code, then try this within an hour.",
                    });
                }
                return;
            }
            if (ctx.path !== "/email-otp/send-verification-otp") return;
            const email = String(ctx.body?.email || "").trim().toLowerCase();
            if (!email || !isDisposable(email)) return;
            const guardDomain = await DomainModel.findOne<Domain>({ name: ctx.headers?.get("domain") });
            if (guardDomain && (await UserModel.exists({ email, domain: guardDomain._id }))) return;
            throw new APIError("BAD_REQUEST", {
                message: "Please use your usual email address. Throwaway addresses cannot be used here.",
            });
        }),
        // The emailed-code sign-in has no "remember me" of its own; password sign-in does. With two-step sign-in on, the
        // choice comes again with the second step's code (the session is made there).
        after: createAuthMiddleware(async (ctx) => {
            const changed = changing.get(ctx.context);
            if (changed && !((ctx.context as any).returned instanceof Error)) {
                const domain = await DomainModel.findOne<Domain>({ name: ctx.headers?.get("domain") });
                await signInChanged(domain, changed, TWO_STEP_TOLD[ctx.path], addressOf(ctx.headers));
            }
            if (
                ctx.path !== "/sign-in/email-otp" &&
                ctx.path !== "/two-factor/verify-totp" &&
                ctx.path !== "/two-factor/verify-backup-code"
            )
                return;
            if (ctx.headers?.get("x-keep-signed-in") !== "no") return;
            const signedIn = ctx.context.newSession;
            if (!signedIn) return;
            await ctx.context.internalAdapter.updateSession(
                signedIn.session.token,
                { expiresAt: new Date(Date.now() + DAY * 1000) },
            );
            await setSessionCookie(ctx, signedIn, true);
        }),
    },
    session: {
        ...getSessionConfig(),
        expiresIn: KEEP_SIGNED_IN_SECONDS,
        updateAge: DAY,
    },
});

const authInstances = new Map<string, ReturnType<typeof betterAuth>>();

export const getAuth = (baseURL = "") => {
    if (!authInstances.has(baseURL)) {
        authInstances.set(baseURL, betterAuth(createAuthConfig(baseURL)));
    }

    return authInstances.get(baseURL)!;
};

export const auth = getAuth();
