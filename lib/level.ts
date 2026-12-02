import { env } from "cloudflare:workers";

/**
 * Poziom kursanta. Kursant deklaruje go sam (rejestracja, „Moje konto”) na własną odpowiedzialność;
 * lektor może go potwierdzić w panelu (levelVerifiedAt). Reklamacje „za trudne / za łatwe”
 * rozpatrujemy tylko przy poziomie potwierdzonym (regulamin).
 */
import { isLevel, LEVELS, type Level } from "@/lib/levelList";

export { isLevel, LEVELS, type Level };

export type UserLevel = { level: Level | null; declaredAt: string | null; verifiedAt: string | null };

export async function getUserLevel(userId: string): Promise<UserLevel> {
  const row = await env.DB.prepare("SELECT level, levelDeclaredAt, levelVerifiedAt FROM users WHERE id = ?")
    .bind(userId)
    .first<{ level: Level | null; levelDeclaredAt: string | null; levelVerifiedAt: string | null }>();
  return { level: row?.level ?? null, declaredAt: row?.levelDeclaredAt ?? null, verifiedAt: row?.levelVerifiedAt ?? null };
}

/**
 * Każdy płatny zakup wymaga poziomu (konto „Zgłoś się do nas” czeka, aż poziom ustali lektor).
 * Sprawdzają to trasy płatności (`/api/checkout`, `/api/cart/checkout`, `/api/offer/checkout`) i strony zakupu.
 */
export async function hasLevel(userId: string): Promise<boolean> {
  return (await getUserLevel(userId)).level !== null;
}
