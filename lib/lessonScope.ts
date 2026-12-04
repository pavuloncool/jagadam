import { env } from "cloudflare:workers";
import { CUSTOM_ENT_WHERE } from "@/lib/offers";
import { allocateGrants, windowPending, type AllocatedGrant } from "@/lib/validity";

/**
 * Lekcje z zamówienia specjalnego (oferta indywidualna z podcastami na zamówienie) są tylko do podcastów
 * z tego zamówienia i dopiero po ich dostarczeniu (decyzja 4.12.2026). Reszta lekcji (pakiet, prezent,
 * „Lekcja do podcastu”) działa jak dotąd, do dowolnego podcastu z konta.
 */
export async function offerLessonScope(userId: string) {
  const { results } = await env.DB.prepare(
    `SELECT o.purchase_id AS pid, (SELECT json_group_array(e.podcast_id) FROM entitlements e WHERE ${CUSTOM_ENT_WHERE}) AS ready
     FROM offers o JOIN purchases p ON p.id = o.purchase_id
     WHERE o.user_id = ? AND o.status = 'paid' AND p.status = 'paid' AND o.custom_podcasts > 0`,
  )
    .bind(userId)
    .all<{ pid: number; ready: string }>();
  const scope = new Map<number, Set<string>>();
  for (const r of results) {
    let ids: string[] = [];
    try {
      const v = JSON.parse(r.ready);
      if (Array.isArray(v)) ids = v.filter((x): x is string => typeof x === "string");
    } catch {}
    scope.set(r.pid, new Set(ids));
  }
  return scope;
}

export type LessonScope = Awaited<ReturnType<typeof offerLessonScope>>;

/** Czy wolna lekcja z tej transzy może iść do podcastu (null = dowolny z konta; transza zamówienia: do jego podcastu). */
export function grantFits(scope: LessonScope, g: Pick<AllocatedGrant, "purchase_id" | "expires_at">, podcastId: string | null) {
  const s = g.purchase_id !== null ? scope.get(g.purchase_id) : undefined;
  if (!s) return true;
  if (windowPending(g.expires_at)) return false;
  return podcastId === null ? s.size > 0 : s.has(podcastId);
}

/** Podcasty (z podanych), do których kursant może teraz umówić lekcję z salda: „Umów lekcję” zamiast „Dokup lekcję”. */
export async function bookablePodcasts(userId: string, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const [grants, scope] = await Promise.all([allocateGrants(env.DB, userId), offerLessonScope(userId)]);
  const now = Math.floor(Date.now() / 1000);
  const open = grants.filter((g) => g.free > 0 && g.expires_at > now);
  return new Set(ids.filter((id) => open.some((g) => grantFits(scope, g, id))));
}

/** Wolne, ważne transze, z których można umówić lekcję do podcastu (od najwcześniej wygasającej). */
export async function eligibleGrants(userId: string, podcastId: string | null) {
  const [grants, scope] = await Promise.all([allocateGrants(env.DB, userId), offerLessonScope(userId)]);
  const now = Math.floor(Date.now() / 1000);
  return grants.filter((g) => g.free > 0 && g.expires_at > now && grantFits(scope, g, podcastId));
}
