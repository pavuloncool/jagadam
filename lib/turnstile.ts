import { env } from "cloudflare:workers";

/**
 * Weryfikacja tokenu Cloudflare Turnstile po stronie serwera (formularze poza Better Auth).
 * Rejestrację sprawdza plugin captcha Better Auth.
 */
export async function verifyTurnstile(token: string | null | undefined, ip?: string | null) {
  if (!token || !env.TURNSTILE_SECRET_KEY) return false;
  const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token });
  if (ip) body.set("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    if (!res.ok) return false;
    return ((await res.json()) as { success?: boolean }).success === true;
  } catch (e) {
    console.error("[turnstile] verify", e);
    return false;
  }
}
