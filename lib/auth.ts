import { env, waitUntil } from "cloudflare:workers";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { captcha } from "better-auth/plugins";
import { sendTemplateEmail } from "@/lib/email";
import { isLevel } from "@/lib/level";
import { LEVEL_UNKNOWN } from "@/lib/levelList";
import { REFERRAL_COOKIE, ensureReferralCode, findAmbassadorByCode, normalizeCode, readCookie } from "@/lib/referrals";
import { getCurrentLegal, getDemoPodcasts } from "@/lib/sanity";

/**
 * Pola, które formularz rejestracji wysyła obok name/email/password.
 * Nie są polami użytkownika w Better Auth (te mają input: false), więc nie da się ich
 * ustawić ani zmienić bezpośrednio; zapisuje je hook przy tworzeniu konta. Nazwy nie mogą
 * pokrywać się z polami użytkownika (stąd `declaredLevel`, nie `level`): Better Auth odrzuca
 * takie zapytanie kodem FIELD_NOT_ALLOWED.
 */
export type SignupExtras = { acceptTerms?: string; acceptPrivacy?: string; marketing?: boolean; declaredLevel?: string };

/** Limit jednoczesnych sesji na konto (CLAUDE.md, rozdz. 5). */
const MAX_SESSIONS = 2;

/** Kody błędów, które formularz zamienia na teksty z Sanity. */
export const SIGNUP_ERRORS = { LEGAL_REQUIRED: "LEGAL_REQUIRED", LEGAL_OUTDATED: "LEGAL_OUTDATED", LEVEL_REQUIRED: "LEVEL_REQUIRED" } as const;

async function checkLegalAcceptance(body: SignupExtras) {
  if (!body.acceptTerms || !body.acceptPrivacy) {
    throw new APIError("BAD_REQUEST", { code: SIGNUP_ERRORS.LEGAL_REQUIRED, message: "Legal acceptance required" });
  }
  const [terms, privacy] = await Promise.all([
    getCurrentLegal("terms", { fresh: true }),
    getCurrentLegal("privacy", { fresh: true }),
  ]);
  if (!terms || !privacy) throw new Error("Brak aktualnego regulaminu lub polityki prywatności w Sanity");
  if (body.acceptTerms !== terms.version || body.acceptPrivacy !== privacy.version) {
    throw new APIError("BAD_REQUEST", { code: SIGNUP_ERRORS.LEGAL_OUTDATED, message: "Legal documents changed" });
  }
  return { terms: terms.version, privacy: privacy.version };
}

function createAuth() {
  return betterAuth({
    database: env.DB,
    secret: env.BETTER_AUTH_SECRET,
    // Bez BETTER_AUTH_URL Better Auth bierze adres z żądania (wystarcza na workers.dev i localhost).
    baseURL: env.BETTER_AUTH_URL || undefined,
    trustedOrigins: [
      "http://localhost:3000",
      "https://jagadam.online",
      "https://jagadam.pavulon-cool.workers.dev",
      ...(env.BETTER_AUTH_URL ? [env.BETTER_AUTH_URL] : []),
    ],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      requireEmailVerification: true,
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: 24 * 60 * 60,
      sendVerificationEmail: async ({ user, url }) => {
        // Nie czekamy na wysyłkę: odpowiedź nie zdradza czasem, czy konto istniało.
        waitUntil(
          sendTemplateEmail("auth.verifyEmail", user.email, { name: user.name, url }).catch((e) =>
            console.error("[auth] verification email failed", e),
          ),
        );
      },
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
        privacyVersionAccepted: { type: "string", required: false, input: false },
        legalAcceptedAt: { type: "date", required: false, input: false },
        lastLoginAt: { type: "date", required: false, input: false },
        level: { type: "string", required: false, input: false },
        levelDeclaredAt: { type: "date", required: false, input: false },
        levelVerifiedAt: { type: "date", required: false, input: false },
        // IP z rejestracji: tylko do oceny polecenia samego siebie; cron kasuje po 60 dniach (lib/referrals.ts).
        signupIp: { type: "string", required: false, input: false, returned: false },
        signupIpAt: { type: "date", required: false, input: false, returned: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user, ctx) => {
            const body = (ctx?.body ?? {}) as SignupExtras;
            const legal = await checkLegalAcceptance(body);
            // Poziom deklaruje kursant przy rejestracji (na własną odpowiedzialność; potwierdza lektor).
            // „Zgłoś się do nas” (LEVEL_UNKNOWN): konto bez poziomu, poziom ustala lektor; do tego czasu bez zakupów.
            const unknownLevel = body.declaredLevel === LEVEL_UNKNOWN;
            if (!unknownLevel && !isLevel(body.declaredLevel)) {
              throw new APIError("BAD_REQUEST", { code: SIGNUP_ERRORS.LEVEL_REQUIRED, message: "Level required" });
            }
            // Kod z linku polecającego (cookie 30 dni) przypinamy do konta tylko przy rejestracji.
            const cookie = ctx?.request?.headers.get("cookie") ?? ctx?.headers?.get("cookie");
            const ambassadorId = await findAmbassadorByCode(normalizeCode(readCookie(cookie, REFERRAL_COOKIE)));
            const ip = (ctx?.request?.headers ?? ctx?.headers)?.get("cf-connecting-ip") ?? null;
            return {
              data: {
                ...user,
                termsVersionAccepted: legal.terms,
                privacyVersionAccepted: legal.privacy,
                legalAcceptedAt: new Date(),
                marketingConsent: body.marketing === true,
                ...(unknownLevel ? {} : { level: body.declaredLevel, levelDeclaredAt: new Date() }),
                ...(ambassadorId ? { referredByUserId: ambassadorId, referredAt: new Date() } : {}),
                ...(ip ? { signupIp: ip, signupIpAt: new Date() } : {}),
              },
            };
          },
          after: async (user) => {
            await ensureReferralCode(user.id).catch((e) => console.error("[auth] referral code", e));
            // Każde nowe konto dostaje dostęp do podcastów demo.
            const demos = await getDemoPodcasts();
            if (demos.length === 0) return;
            await env.DB.batch(
              demos.map((p) =>
                env.DB.prepare(
                  "INSERT OR IGNORE INTO entitlements (user_id, podcast_id, source) VALUES (?, ?, 'demo')",
                ).bind(user.id, p._id),
              ),
            );
          },
        },
      },
      session: {
        create: {
          after: async (session) => {
            await env.DB.batch([
              env.DB.prepare("UPDATE users SET lastLoginAt = ? WHERE id = ?").bind(
                new Date().toISOString(),
                session.userId,
              ),
              // Najwyżej MAX_SESSIONS aktywnych sesji: nowe logowanie wylogowuje najstarsze urządzenie.
              env.DB.prepare(
                `DELETE FROM session WHERE userId = ?1 AND id NOT IN (
                   SELECT id FROM session WHERE userId = ?1 ORDER BY createdAt DESC, id DESC LIMIT ?2)`,
              ).bind(session.userId, MAX_SESSIONS),
            ]);
          },
        },
      },
    },
    plugins: [
      captcha({
        provider: "cloudflare-turnstile",
        secretKey: env.TURNSTILE_SECRET_KEY,
        endpoints: ["/sign-up/email"],
      }),
    ],
  });
}

let auth: ReturnType<typeof createAuth> | undefined;

export function getAuth() {
  auth ??= createAuth();
  return auth;
}
