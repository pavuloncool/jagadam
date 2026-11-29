import { env } from "cloudflare:workers";

/** Ważność podpisanego linku do audio. */
export const AUDIO_URL_TTL_SEC = 10 * 60;

const enc = new TextEncoder();
let keyPromise: Promise<CryptoKey> | undefined;

// Osobny klucz wyprowadzony z BETTER_AUTH_SECRET, żeby podpisy audio nie dzieliły klucza z sesjami.
function hmacKey() {
  keyPromise ??= (async () => {
    const base = await crypto.subtle.importKey("raw", enc.encode(env.BETTER_AUTH_SECRET), "HKDF", false, [
      "deriveKey",
    ]);
    return crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: enc.encode("jagadam"), info: enc.encode("audio-url-v1") },
      base,
      { name: "HMAC", hash: "SHA-256", length: 256 },
      false,
      ["sign", "verify"],
    );
  })();
  return keyPromise;
}

function b64url(buf: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromB64url(s: string) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0)) as Uint8Array<ArrayBuffer>;
}

const payload = (key: string, exp: number) => enc.encode(`${key}\n${exp}`);

/** Krótkotrwały, podpisany URL do strumienia audio z R2 (ścieżka względna). */
export async function signAudioUrl(audioKey: string, ttlSec = AUDIO_URL_TTL_SEC) {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const sig = b64url(await crypto.subtle.sign("HMAC", await hmacKey(), payload(audioKey, exp)));
  const qs = new URLSearchParams({ k: audioKey, exp: String(exp), sig });
  return { url: `/api/audio/stream?${qs}`, expiresAt: exp };
}

export type AudioUrlCheck = { ok: true; key: string } | { ok: false; status: 403 | 410 };

export async function verifyAudioUrl(params: URLSearchParams): Promise<AudioUrlCheck> {
  const key = params.get("k");
  const exp = Number(params.get("exp"));
  const sig = params.get("sig");
  if (!key || !sig || !Number.isFinite(exp)) return { ok: false, status: 403 };
  let sigBytes: Uint8Array<ArrayBuffer>;
  try {
    sigBytes = fromB64url(sig);
  } catch {
    return { ok: false, status: 403 };
  }
  const valid = await crypto.subtle.verify("HMAC", await hmacKey(), sigBytes, payload(key, exp));
  if (!valid) return { ok: false, status: 403 };
  if (exp < Math.floor(Date.now() / 1000)) return { ok: false, status: 410 };
  return { ok: true, key };
}
