import { createAuthClient } from "better-auth/client";
import { emailOTPClient } from "better-auth/client/plugins";
import { ssoClient } from "@better-auth/sso/client";

type AuthClientResult = Promise<{
    // A sign-in that still needs the second step (two-step sign-in, auth.ts) answers { twoFactorRedirect: true }.
    data?: { twoFactorRedirect?: boolean } | null;
    error?: {
        message?: string;
    } | null;
}>;

type AuthClient = {
    emailOtp: {
        sendVerificationOtp: (input: {
            email: string;
            type: "sign-in";
        }) => AuthClientResult;
    };
    signIn: {
        emailOtp: (input: {
            email: string;
            otp: string;
            fetchOptions?: { headers?: Record<string, string> };
        }) => AuthClientResult;
        email: (input: {
            email: string;
            password: string;
            rememberMe?: boolean;
        }) => AuthClientResult;
        sso: (input: {
            providerId: string;
            callbackURL?: string;
        }) => AuthClientResult;
    };
    signOut: (input?: {
        fetchOptions?: { onSuccess?: () => void };
    }) => AuthClientResult;
};

export const authClient = createAuthClient({
    plugins: [emailOTPClient(), ssoClient()],
}) as unknown as AuthClient;
