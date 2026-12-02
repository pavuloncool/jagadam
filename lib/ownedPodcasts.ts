import { env } from "cloudflare:workers";
import { formatMeeting } from "@/lib/lessons";
import { getPodcastNumbers } from "@/lib/podcastNumber";
import { getPodcasts, pick, type Podcast } from "@/lib/sanity";

export type OwnedPodcast = { id: string; title: string; number: string; podcast: Podcast };

/**
 * Podcasty na koncie kursanta, do których można dokupić lekcję albo przypisać rezerwację:
 * kupione i z prezentu (`source` purchase/gift), bez demo. Kolejność: od najnowszego dostępu.
 */
export async function listOwnedPodcasts(userId: string): Promise<OwnedPodcast[]> {
  const { results } = await env.DB.prepare(
    "SELECT podcast_id FROM entitlements WHERE user_id = ? AND source IN ('purchase', 'gift') ORDER BY created_at DESC",
  )
    .bind(userId)
    .all<{ podcast_id: string }>();
  const ids = results.map((r) => r.podcast_id);
  const [podcasts, numbers] = await Promise.all([getPodcasts(ids), getPodcastNumbers(ids)]);
  const byId = new Map(podcasts.filter((p) => !p.isDemo).map((p) => [p._id, p]));
  return ids
    .filter((id) => byId.has(id))
    .map((id) => {
      const p = byId.get(id)!;
      return { id, title: pick(p.title) ?? id, number: numbers.get(id) ?? id, podcast: p };
    });
}

/** Czy kursant ma ten podcast (kupiony albo z prezentu, nie demo). */
export async function ownsPodcast(userId: string, podcastId: string) {
  return (await listOwnedPodcasts(userId)).some((p) => p.id === podcastId);
}

/** Etykiety „P-007 · Tytuł” dla podcastów rezerwacji (panel, e-maile, konto). */
export async function podcastLabels(ids: (string | null | undefined)[]) {
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  const [podcasts, numbers] = await Promise.all([getPodcasts(unique), getPodcastNumbers(unique)]);
  const title = new Map(podcasts.map((p) => [p._id, pick(p.title) ?? p._id]));
  return new Map(unique.map((id) => [id, `${numbers.get(id) ?? id} · ${title.get(id) ?? id}`]));
}

/** Linie „- pon 8.12, 17:00 · P-007 · Tytuł” do e-maili o rezerwacjach. */
export async function bookingLines(rows: { meeting1_at: string; podcast_id?: string | null }[]) {
  const labels = await podcastLabels(rows.map((r) => r.podcast_id));
  return rows
    .map((r) => {
      const label = r.podcast_id ? labels.get(r.podcast_id) : null;
      return `- ${formatMeeting(r.meeting1_at)}${label ? ` · ${label}` : ""}`;
    })
    .join("\n");
}
