import { env } from "cloudflare:workers";

/**
 * Zgłoszenie „ustalmy mój poziom”: kursant wybrał przy rejestracji „Zgłoś się do nas”, a w „Moje konto”
 * wysyła formularz kontaktu. Zapis w `leads` (`kind = 'level'`, status `new` → `closed`).
 * Zamyka je ustawienie poziomu przez lektora (`verifyLevel` w karcie kursanta).
 */
export const CONTACT_PREFS = ["email", "phone"] as const;
export type ContactPref = (typeof CONTACT_PREFS)[number];

export type LevelRequest = {
  id: number;
  message: string | null;
  phone: string | null;
  contact_pref: ContactPref | null;
  created_at: number;
};

export async function getOpenLevelRequest(userId: string): Promise<LevelRequest | null> {
  return env.DB.prepare(
    `SELECT id, message, phone, contact_pref, created_at FROM leads
     WHERE user_id = ? AND kind = 'level' AND status = 'new' ORDER BY id DESC LIMIT 1`,
  )
    .bind(userId)
    .first<LevelRequest>();
}

export async function closeLevelRequests(userId: string) {
  await env.DB.prepare("UPDATE leads SET status = 'closed' WHERE user_id = ? AND kind = 'level' AND status = 'new'")
    .bind(userId)
    .run();
}

export async function countOpenLevelRequests(): Promise<number> {
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM leads WHERE kind = 'level' AND status = 'new'").first<{ n: number }>();
  return row?.n ?? 0;
}
