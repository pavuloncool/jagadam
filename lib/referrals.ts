import { env, waitUntil } from "cloudflare:workers";
import { expiresSql } from "@/lib/validity";
import { sendTemplateEmail } from "@/lib/email";

/**
 * Polecenia (CLAUDE.md, rozdz. 7).
 * - Każde konto ma kod polecający (np. JULIA100); link to `<origin>/?kod=JULIA100`.
 * - Wejście z linku zapisuje kod w cookie na 30 dni; rejestracja przypina go do konta.
 * - Nagrodę (jednorazowy kod na lekcję, np. FREE-JULIA-7K2Q) nadaje webhook w tym samym batchu co zakup.
 */

export const REFERRAL_COOKIE = "jagadam_ref";
export const REFERRAL_COOKIE_DAYS = 30;
/** Okno od rejestracji poleconej osoby, w którym zakup daje nagrodę. */
export const REFERRAL_WINDOW_DAYS = 30;
/** Okno od zakupu, w którym zwrot unieważnia niewykorzystany kod. */
export const REFERRAL_REFUND_DAYS = 30;
/** Produkty, których zakup daje nagrodę niezależnie od kwoty (po typie, nie po kwocie). */
export const REFERRAL_PRODUCTS = ["lesson_package", "package_continuation"] as const;

// Bez znaków mylących się na oko (0/O, 1/I/L).
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

function randomChars(n: number) {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/** „Julia Nowak” → „JULIA”; same litery A–Z, najwyżej 10 znaków. */
function namePart(name: string) {
  const word = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[łŁ]/g, "L")
    .toUpperCase()
    .split(/[^A-Z]+/)
    .find((w) => w.length > 0);
  return (word ?? "JAGADAM").slice(0, 10);
}

export function normalizeCode(v: string | null | undefined) {
  const s = (v ?? "").trim().toUpperCase();
  return /^[A-Z0-9-]{3,40}$/.test(s) ? s : null;
}

/** Kod polecający konta; nadawany przy pierwszej potrzebie (rejestracja lub zakładka „Poleć”). */
export async function ensureReferralCode(userId: string): Promise<string> {
  const user = await env.DB.prepare("SELECT name, referralCode FROM users WHERE id = ?")
    .bind(userId)
    .first<{ name: string; referralCode: string | null }>();
  if (!user) throw new Error("Brak konta");
  if (user.referralCode) return user.referralCode;
  const base = namePart(user.name);
  for (let i = 0; i < 20; i++) {
    // Najpierw krótkie, czytelne kody (JULIA100–JULIA999), potem dłuższe.
    const suffix = i < 10 ? String(100 + Math.floor(Math.random() * 900)) : randomChars(4);
    const code = `${base}${suffix}`;
    try {
      const res = await env.DB.prepare("UPDATE users SET referralCode = ? WHERE id = ? AND referralCode IS NULL")
        .bind(code, userId)
        .run();
      if (res.meta.changes === 1) return code;
      break; // ktoś nadał kod równolegle
    } catch (e) {
      if (!String(e).includes("UNIQUE")) throw e;
    }
  }
  const again = await env.DB.prepare("SELECT referralCode FROM users WHERE id = ?")
    .bind(userId)
    .first<{ referralCode: string | null }>();
  if (!again?.referralCode) throw new Error("Nie udało się nadać kodu polecającego");
  return again.referralCode;
}

/** Ambasador po kodzie z cookie (do przypięcia przy rejestracji). */
export async function findAmbassadorByCode(code: string | null) {
  if (!code) return null;
  const row = await env.DB.prepare("SELECT id FROM users WHERE referralCode = ?").bind(code).first<{ id: string }>();
  return row?.id ?? null;
}

export function readCookie(header: string | null | undefined, name: string) {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

/** Kod nagrody, np. FREE-JULIA-7K2Q (część imienia z kodu polecającego ambasadora). */
export function rewardCode(ambassadorReferralCode: string | null) {
  const part = ambassadorReferralCode?.match(/^[A-Z]+/)?.[0] ?? "JAGADAM";
  return `FREE-${part}-${randomChars(4)}`;
}

export function referralThreshold() {
  const n = Number(env.REFERRAL_PODCAST_THRESHOLD);
  if (!Number.isInteger(n) || n <= 0) throw new Error("Brak REFERRAL_PODCAST_THRESHOLD w konfiguracji");
  return n;
}

// --- Realizacja kodu nagrody --------------------------------------------------------

export type RedeemResult = "done" | "unknown" | "used" | "expired" | "revoked";

/**
 * Ambasador realizuje kod: +1 lekcja. Jeden batch: saldo rośnie tylko, jeśli UPDATE oznaczył
 * kod jako wykorzystany (niewykorzystany, nieunieważniony, w terminie), więc podwójne
 * kliknięcie nie doda dwóch lekcji.
 */
export async function redeemReward(userId: string, rawCode: string): Promise<RedeemResult> {
  const code = normalizeCode(rawCode);
  if (!code) return "unknown";
  const [update] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE referral_rewards SET redeemed_at = unixepoch()
       WHERE code = ? AND ambassador_id = ? AND redeemed_at IS NULL AND revoked_at IS NULL AND expires_at > unixepoch()`,
    ).bind(code, userId),
    env.DB.prepare(
      `INSERT INTO lesson_balance (user_id, lessons_total) SELECT ?, 1 WHERE changes() = 1
       ON CONFLICT(user_id) DO UPDATE SET lessons_total = lessons_total + 1, updated_at = unixepoch()`,
    ).bind(userId),
    env.DB.prepare(
      `INSERT INTO lesson_ledger (user_id, kind, delta_total, reward_id)
       SELECT ?, 'referral', 1, id FROM referral_rewards WHERE code = ? AND changes() = 1`,
    ).bind(userId, code),
    // Lekcja z nagrody ważna jak lekcje z zakupu (lib/validity.ts), liczone od wykorzystania kodu.
    env.DB.prepare(
      `INSERT INTO lesson_grants (user_id, source, qty, expires_at, reward_id)
       SELECT ?, 'referral', 1, ${expiresSql()}, id FROM referral_rewards WHERE code = ? AND changes() = 1`,
    ).bind(userId, code),
  ]);
  if (update.meta.changes === 1) {
    waitUntil(notifyRedeemed(userId, code).catch((e) => console.error("[referral] admin e-mail", e)));
    return "done";
  }

  const row = await env.DB.prepare(
    "SELECT redeemed_at, revoked_at, expires_at FROM referral_rewards WHERE code = ? AND ambassador_id = ?",
  )
    .bind(code, userId)
    .first<{ redeemed_at: number | null; revoked_at: number | null; expires_at: number }>();
  if (!row) return "unknown";
  if (row.redeemed_at) return "used";
  if (row.revoked_at) return "revoked";
  return "expired";
}

/** Admin dostaje znać, że ambasador wykorzystał kod i ma lekcję do umówienia. */
async function notifyRedeemed(userId: string, code: string) {
  const row = await env.DB.prepare(
    `SELECT a.name, a.email, u.name AS referee, b.lessons_total - b.lessons_used AS left_n
     FROM referral_rewards r JOIN users a ON a.id = r.ambassador_id JOIN users u ON u.id = r.referee_id
     LEFT JOIN lesson_balance b ON b.user_id = a.id
     WHERE r.code = ?`,
  )
    .bind(code)
    .first<{ name: string; email: string; referee: string; left_n: number | null }>();
  if (!row) return;
  await sendTemplateEmail(
    "admin.rewardRedeemed",
    env.CONTACT_EMAIL,
    {
      name: row.name,
      email: row.email,
      code,
      referee: row.referee,
      left: row.left_n ?? 0,
      url: `${env.BETTER_AUTH_URL}/admin/uzytkownicy/${userId}`,
    },
    undefined,
    row.email,
  );
}

export type RewardStatus = "active" | "redeemed" | "revoked" | "expired";

export function rewardStatus(r: { redeemed_at: number | null; revoked_at: number | null; expires_at: number }): RewardStatus {
  if (r.redeemed_at) return "redeemed";
  if (r.revoked_at) return "revoked";
  if (r.expires_at <= Date.now() / 1000) return "expired";
  return "active";
}
