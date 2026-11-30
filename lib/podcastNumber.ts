import { env } from "cloudflare:workers";

/** Krótki numer podcastu do pokazania ludziom: 7 → „P-007”. */
export const formatPodcastNumber = (n: number) => `P-${String(n).padStart(3, "0")}`;

async function select(ids: string[]) {
  const { results } = await env.DB.prepare(
    `SELECT podcast_id, number FROM podcast_numbers WHERE podcast_id IN (${ids.map(() => "?").join(",")})`,
  )
    .bind(...ids)
    .all<{ podcast_id: string; number: number }>();
  return new Map(results.map((r) => [r.podcast_id, formatPodcastNumber(r.number)]));
}

/**
 * Numery podcastów (_id → „P-007”). Podcast bez numeru dostaje kolejny wolny, w podanej kolejności
 * (panel admina podaje listę od najstarszego). Numer raz nadany się nie zmienia.
 */
export async function getPodcastNumbers(podcastIds: string[]) {
  const ids = [...new Set(podcastIds)];
  if (ids.length === 0) return new Map<string, string>();
  const found = await select(ids);
  const missing = ids.filter((id) => !found.has(id));
  if (missing.length === 0) return found;
  await env.DB.batch(
    missing.map((id) => env.DB.prepare("INSERT OR IGNORE INTO podcast_numbers (podcast_id) VALUES (?)").bind(id)),
  );
  return select(ids);
}

export async function getPodcastNumber(podcastId: string) {
  return (await getPodcastNumbers([podcastId])).get(podcastId) ?? podcastId;
}
