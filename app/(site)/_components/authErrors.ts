/** Klucze tekstów błędów (Sanity) używane przez formularze logowania i rejestracji. */
export const AUTH_ERROR_KEYS = [
  "error.generic",
  "error.turnstile",
  "error.legal",
  "error.legalOutdated",
  "error.level",
  "error.invalidCredentials",
  "error.emailNotVerified",
  "error.passwordTooShort",
  "error.invalidEmail",
  "error.tooManyRequests",
] as const;

export type AuthErrorKey = (typeof AUTH_ERROR_KEYS)[number];

/** Odpowiedź błędu z Better Auth → klucz tekstu. */
export async function authErrorKey(res: Response): Promise<AuthErrorKey> {
  if (res.status === 429) return "error.tooManyRequests";
  const body = (await res.json().catch(() => ({}))) as { code?: string };
  switch (body.code) {
    case "MISSING_RESPONSE":
    case "VERIFICATION_FAILED":
      return "error.turnstile";
    case "LEGAL_REQUIRED":
      return "error.legal";
    case "LEGAL_OUTDATED":
      return "error.legalOutdated";
    case "LEVEL_REQUIRED":
      return "error.level";
    case "INVALID_EMAIL_OR_PASSWORD":
      return "error.invalidCredentials";
    case "EMAIL_NOT_VERIFIED":
      return "error.emailNotVerified";
    case "PASSWORD_TOO_SHORT":
      return "error.passwordTooShort";
    case "INVALID_EMAIL":
      return "error.invalidEmail";
    default:
      return "error.generic";
  }
}
