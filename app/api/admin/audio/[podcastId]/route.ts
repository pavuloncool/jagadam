import { env } from "cloudflare:workers";
import { isAdmin } from "@/lib/admin";
import { getAuth } from "@/lib/auth";
import { getPodcast, isAudioKeyShared } from "@/lib/sanity";
import { setPodcastAudioKey } from "@/lib/sanityWrite";

/** Limit treści żądania na Workers (plan darmowy) to 100 MB. */
const MAX_BYTES = 95 * 1024 * 1024;
const EXT: Record<string, string> = { "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/aac": "aac" };

/**
 * Upload nagrania podcastu do R2 (surowe body, Content-Type audio/*).
 * Zapisuje pod nowym kluczem, ustawia audioKey w Sanity, a potem usuwa poprzedni plik,
 * jeśli żaden inny podcast go nie używa.
 */
export async function PUT(request: Request, { params }: { params: Promise<{ podcastId: string }> }) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session || !isAdmin(session.user)) return Response.json({ error: "forbidden" }, { status: 403 });

  const { podcastId } = await params;
  const podcast = await getPodcast(podcastId, { fresh: true });
  if (!podcast) return Response.json({ error: "admin.audio.errNoPodcast" }, { status: 404 });

  const type = (request.headers.get("content-type") ?? "").split(";")[0].trim();
  const ext = EXT[type];
  if (!ext) return Response.json({ error: "admin.audio.errType" }, { status: 415 });
  const length = Number(request.headers.get("content-length"));
  if (!length || !request.body) return Response.json({ error: "admin.audio.errEmpty" }, { status: 411 });
  if (length > MAX_BYTES) return Response.json({ error: "admin.audio.errSize" }, { status: 413 });

  const key = `podcasts/${podcastId}-${Date.now()}.${ext}`;
  await env.AUDIO.put(key, request.body, { httpMetadata: { contentType: type } });

  try {
    await setPodcastAudioKey(podcastId, key);
  } catch (e) {
    await env.AUDIO.delete(key);
    console.error("[admin] audioKey update failed", e);
    return Response.json({ error: "admin.audio.errSanity" }, { status: 502 });
  }

  const old = podcast.audioKey;
  if (old && old !== key && !(await isAudioKeyShared(old, podcastId))) await env.AUDIO.delete(old);

  return Response.json({ ok: true, key });
}
