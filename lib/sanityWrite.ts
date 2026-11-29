import { env } from "cloudflare:workers";
import { apiVersion, dataset, projectId } from "@/sanity/env";

/**
 * Zapis do Sanity tylko dla panelu admina (token SANITY_API_WRITE_TOKEN).
 * Ustawia audioKey w opublikowanym dokumencie podcastu i w jego szkicu, jeśli istnieje,
 * żeby późniejsza publikacja szkicu nie nadpisała klucza.
 */
export async function setPodcastAudioKey(podcastId: string, audioKey: string) {
  if (!env.SANITY_API_WRITE_TOKEN) throw new Error("Brak SANITY_API_WRITE_TOKEN");
  const base = `https://${projectId}.api.sanity.io/v${apiVersion}/data`;
  const auth = { Authorization: `Bearer ${env.SANITY_API_WRITE_TOKEN}` };

  const draftId = `drafts.${podcastId}`;
  const q = await fetch(
    `${base}/query/${dataset}?query=${encodeURIComponent("*[_id in $ids]._id")}&%24ids=${encodeURIComponent(JSON.stringify([podcastId, draftId]))}&perspective=raw`,
    { headers: auth },
  );
  if (!q.ok) throw new Error(`Sanity query ${q.status}`);
  const existing = ((await q.json()) as { result: string[] }).result;
  if (!existing.includes(podcastId)) throw new Error("Podcast nie jest opublikowany");

  const mutations = existing.map((id) => ({ patch: { id, set: { audioKey } } }));
  const res = await fetch(`${base}/mutate/${dataset}?returnIds=true`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({ mutations }),
  });
  if (!res.ok) throw new Error(`Sanity mutate ${res.status}: ${(await res.text()).slice(0, 200)}`);
}
