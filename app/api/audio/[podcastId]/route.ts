import { env } from "cloudflare:workers";
import { isAdmin } from "@/lib/admin";
import { signAudioUrl } from "@/lib/audio";
import { getAuth } from "@/lib/auth";
import { getPodcast } from "@/lib/sanity";

const noStore = { "Cache-Control": "private, no-store" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: noStore });

/**
 * Zwraca krótkotrwały podpisany URL do nagrania.
 * Demo: bez konta. Pozostałe: sesja (inaczej 401) i wpis w entitlements (inaczej 403).
 */
export async function GET(request: Request, { params }: { params: Promise<{ podcastId: string }> }) {
  const { podcastId } = await params;
  // Bez CDN: po wgraniu nowego nagrania CDN Sanity przez chwilę zwraca stary audioKey.
  const podcast = await getPodcast(podcastId, { fresh: true });

  if (!podcast?.isDemo) {
    const session = await getAuth().api.getSession({ headers: request.headers });
    // 401 także dla nieistniejącego podcastu, żeby nie zdradzać, co jest w katalogu.
    if (!session) return json({ error: "unauthorized" }, 401);
    if (!podcast) return json({ error: "not_found" }, 404);
    if (!isAdmin(session.user)) {
      const row = await env.DB.prepare("SELECT 1 FROM entitlements WHERE user_id = ? AND podcast_id = ?")
        .bind(session.user.id, podcastId)
        .first();
      if (!row) return json({ error: "forbidden" }, 403);
    }
  }

  if (!podcast.audioKey) return json({ error: "no_audio" }, 404);
  return json(await signAudioUrl(podcast.audioKey));
}
