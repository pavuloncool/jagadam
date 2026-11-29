import { env } from "cloudflare:workers";
import { betterAuth } from "better-auth";

function createAuth() {
  return betterAuth({
    database: env.DB,
    secret: env.BETTER_AUTH_SECRET,
    // Bez BETTER_AUTH_URL Better Auth bierze adres z żądania (wystarcza na workers.dev i localhost).
    baseURL: env.BETTER_AUTH_URL || undefined,
    trustedOrigins: ["http://localhost:3000", "https://jagadam.online", ...(env.BETTER_AUTH_URL ? [env.BETTER_AUTH_URL] : [])],
    emailAndPassword: {
      enabled: true,
      // Flow 1 włączy wymóg potwierdzenia adresu (Resend).
      requireEmailVerification: false,
    },
    user: {
      modelName: "users",
      additionalFields: {
        role: { type: "string", defaultValue: "user", input: false },
        referralCode: { type: "string", required: false, input: false },
        referredByUserId: { type: "string", required: false, input: false },
        referredAt: { type: "date", required: false, input: false },
        marketingConsent: { type: "boolean", defaultValue: false, input: false },
        termsVersionAccepted: { type: "string", required: false, input: false },
        lastLoginAt: { type: "date", required: false, input: false },
      },
    },
  });
}

let auth: ReturnType<typeof createAuth> | undefined;

export function getAuth() {
  auth ??= createAuth();
  return auth;
}
