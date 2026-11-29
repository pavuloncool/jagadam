import { env } from "cloudflare:workers";
import { canAccessPodcast } from "@/lib/access";
import { getAuth } from "@/lib/auth";
import { getPodcast } from "@/lib/sanity";

/** Zapis pozycji odtwarzania (pauza, zamknięcie karty przez sendBeacon). Body: { podcastId, position }. */
export async function POST(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return new Response(null, { status: 401 });

  let body: { podcastId?: unknown; position?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return new Response(null, { status: 400 });
  }
  const podcastId = typeof body.podcastId === "string" ? body.podcastId : "";
  const position = Number(body.position);
  if (!podcastId || !Number.isFinite(position) || position < 0 || position > 24 * 3600) {
    return new Response(null, { status: 400 });
  }

  const podcast = await getPodcast(podcastId);
  if (!podcast || !(await canAccessPodcast(session.user, podcast))) return new Response(null, { status: 403 });

  await env.DB.prepare(
    `INSERT INTO playback_progress (user_id, podcast_id, position_sec, updated_at) VALUES (?, ?, ?, unixepoch())
     ON CONFLICT (user_id, podcast_id) DO UPDATE SET position_sec = excluded.position_sec, updated_at = excluded.updated_at`,
  )
    .bind(session.user.id, podcastId, Math.floor(position))
    .run();
  return new Response(null, { status: 204 });
}
