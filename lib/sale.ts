import { env } from "cloudflare:workers";
import { getUserLevel, type Level } from "@/lib/level";
import { getAllPodcasts, getPodcast, type Podcast } from "@/lib/sanity";

/**
 * Sprzedaż podcastów z biblioteki. Podcast jest w sprzedaży tylko, gdy admin go wystawił
 * (wiersz w `podcast_sale`), ma nagranie i nie jest demo ani podcastem na zamówienie.
 * Jedna reguła dla katalogu, /zakup, /api/checkout, wyborów z pakietu i ofert indywidualnych.
 */

/** Id podcastów wystawionych przez admina. */
export async function getOnSaleIds() {
  const { results } = await env.DB.prepare("SELECT podcast_id FROM podcast_sale").all<{ podcast_id: string }>();
  return new Set(results.map((r) => r.podcast_id));
}

/** Szybki filtr list (katalog, panel): bez liczenia ćwiczeń. */
export function isSellable(podcast: Pick<Podcast, "_id" | "isDemo" | "isPrivate" | "audioKey">, onSale: Set<string>) {
  return !podcast.isDemo && !podcast.isPrivate && !!podcast.audioKey && onSale.has(podcast._id);
}

/** Czy podcast ma nagranie i ćwiczenia, czyli czy wolno go wystawić. */
export async function readiness(podcast: Pick<Podcast, "_id" | "audioKey">) {
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM exercises WHERE podcast_id = ?")
    .bind(podcast._id)
    .first<{ n: number }>();
  const hasAudio = !!podcast.audioKey;
  const hasExercises = (row?.n ?? 0) > 0;
  return { hasAudio, hasExercises, ready: hasAudio && hasExercises };
}

/**
 * Pełne sprawdzenie po stronie serwera przed sprzedażą (świeże dane z Sanity, wiersz sprzedaży,
 * ćwiczenia). Zwraca podcast albo null.
 */
export async function getSellablePodcast(podcastId: string) {
  const [podcast, listed] = await Promise.all([
    getPodcast(podcastId, { fresh: true }),
    env.DB.prepare("SELECT 1 FROM podcast_sale WHERE podcast_id = ?").bind(podcastId).first(),
  ]);
  if (!podcast || !listed || !isSellable(podcast, new Set([podcast._id]))) return null;
  return (await readiness(podcast)).ready ? podcast : null;
}

/**
 * Podcast, który admin może dodać do oferty indywidualnej jako już gotowy: wystawiony z biblioteki
 * albo podcast na zamówienie z nagraniem. Niegotowe idą jako „podcasty do przygotowania”.
 */
export function isOfferable(podcast: Pick<Podcast, "_id" | "isDemo" | "isPrivate" | "audioKey">, onSale: Set<string>) {
  if (podcast.isDemo || !podcast.audioKey) return false;
  return !!podcast.isPrivate || onSale.has(podcast._id);
}

// --- Dostępność pakietu ---------------------------------------------------------------

export type PackageAvailability =
  | { ok: true }
  | { ok: false; reason: "level" }
  | { ok: false; reason: "catalog"; level: Level; need: number; have: number };

/**
 * Pakiet i Kontynuacja dają wybory podcastów. Sprzedajemy je tylko, gdy w sprzedaży jest co najmniej
 * tyle podcastów z poziomu kursanta, których jeszcze nie ma, ile będzie miał wolnych wyborów po zakupie
 * (obecne ważne wybory + wybory z produktu). Wybierać wolno też z innych poziomów, ale do progu się nie liczą.
 * Kursant bez zadeklarowanego poziomu najpierw go ustawia.
 */
export async function packageAvailability(userId: string, picksToAdd: number): Promise<PackageAvailability> {
  if (picksToAdd <= 0) return { ok: true };
  const { level } = await getUserLevel(userId);
  if (!level) return { ok: false, reason: "level" };
  const [podcasts, onSale, owned, picks] = await Promise.all([
    getAllPodcasts(),
    getOnSaleIds(),
    env.DB.prepare("SELECT podcast_id FROM entitlements WHERE user_id = ?").bind(userId).all<{ podcast_id: string }>(),
    env.DB.prepare(
      `SELECT COALESCE(SUM(k.picks_total - k.picks_used), 0) AS n FROM podcast_picks k
       JOIN purchases p ON p.id = k.purchase_id
       WHERE k.user_id = ? AND p.status = 'paid' AND k.expires_at > unixepoch()`,
    )
      .bind(userId)
      .first<{ n: number }>(),
  ]);
  const has = new Set(owned.results.map((r) => r.podcast_id));
  const have = podcasts.filter((p) => p.level === level && isSellable(p, onSale) && !has.has(p._id)).length;
  const need = (picks?.n ?? 0) + picksToAdd;
  return have >= need ? { ok: true } : { ok: false, reason: "catalog", level, need, have };
}
