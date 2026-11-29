import { env } from "cloudflare:workers";
import { verifyAudioUrl } from "@/lib/audio";

/** Strumień audio z prywatnego R2. Działa tylko z ważnym podpisem z /api/audio/[podcastId]. Obsługuje Range. */
export async function GET(request: Request) {
  const check = await verifyAudioUrl(new URL(request.url).searchParams);
  if (!check.ok) return new Response(null, { status: check.status });

  const object = await env.AUDIO.get(check.key, { range: request.headers, onlyIf: request.headers });
  if (!object) return new Response(null, { status: 404 });

  const headers = new Headers({
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    "Content-Disposition": "inline",
    "X-Content-Type-Options": "nosniff",
  });
  object.writeHttpMetadata(headers);
  headers.set("ETag", object.httpEtag);

  if (!("body" in object)) return new Response(null, { status: 304, headers });

  const range = object.range as { offset?: number; length?: number; suffix?: number } | undefined;
  if (range && request.headers.has("range")) {
    const offset = range.suffix !== undefined ? object.size - range.suffix : (range.offset ?? 0);
    const length = range.suffix ?? range.length ?? object.size - offset;
    headers.set("Content-Range", `bytes ${offset}-${offset + length - 1}/${object.size}`);
    headers.set("Content-Length", String(length));
    return new Response(object.body, { status: 206, headers });
  }
  headers.set("Content-Length", String(object.size));
  return new Response(object.body, { status: 200, headers });
}
