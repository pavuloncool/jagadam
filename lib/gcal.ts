import { env } from "cloudflare:workers";

/**
 * Zapis lekcji do kalendarza Google jagadam.online przez Calendar API (konto serwisowe, bez OAuth).
 * Klucz konta serwisowego (JSON) w sekrecie GOOGLE_SERVICE_ACCOUNT_KEY; kalendarz w GOOGLE_CALENDAR_ID
 * (udostępniony temu kontu z prawem „Wprowadzanie zmian w wydarzeniach”). Konto widzi tylko ten kalendarz.
 * Identyfikator wydarzenia jest stały dla rezerwacji (`jagadam<id>`), więc zapis jest idempotentny.
 */

type Key = { client_email: string; private_key: string; token_uri?: string };

export const gcalConfigured = () => !!(env.GOOGLE_SERVICE_ACCOUNT_KEY && env.GOOGLE_CALENDAR_ID);

/** Klucz z sekretu. Odporne na zjedzone spacje (skrypt ze schowka usuwa białe znaki). */
function readKey(): Key {
  const raw = env.GOOGLE_SERVICE_ACCOUNT_KEY;
  if (!raw) throw new Error("Brak GOOGLE_SERVICE_ACCOUNT_KEY");
  const k = JSON.parse(raw) as Key;
  if (!k.client_email || !k.private_key) throw new Error("Klucz konta serwisowego bez client_email / private_key");
  return k;
}

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64urlText = (s: string) => b64url(new TextEncoder().encode(s));

async function importKey(pem: string) {
  const body = pem.replace(/-----[^-]+-----/g, "").replace(/\\n/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
}

let tokenCache: { token: string; exp: number } | undefined;

/** Token dostępu (OAuth 2.0 JWT bearer, zakres calendar.events), pamiętany do 5 min przed wygaśnięciem. */
async function accessToken() {
  const now = Math.floor(Date.now() / 1000);
  if (tokenCache && tokenCache.exp - 300 > now) return tokenCache.token;
  const key = readKey();
  const aud = key.token_uri ?? "https://oauth2.googleapis.com/token";
  const head = b64urlText(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64urlText(
    JSON.stringify({ iss: key.client_email, scope: "https://www.googleapis.com/auth/calendar.events", aud, iat: now, exp: now + 3600 }),
  );
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", await importKey(key.private_key), new TextEncoder().encode(`${head}.${claims}`));
  const res = await fetch(aud, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${head}.${claims}.${b64url(new Uint8Array(sig))}`,
    }),
  });
  if (!res.ok) throw new Error(`Google token: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  tokenCache = { token: j.access_token, exp: now + j.expires_in };
  return j.access_token;
}

const base = () => `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(env.GOOGLE_CALENDAR_ID ?? "")}/events`;
/** Identyfikator wydarzenia: tylko znaki a–v i 0–9 (base32hex), 5–1024 znaki. */
export const eventId = (bookingId: number) => `jagadam${bookingId}`;

export type GEvent = { id: number; start: number; end: number; title: string; description: string };

/** Utworzenie albo aktualizacja wydarzenia (PUT na istniejące, POST z naszym id przy pierwszym zapisie). */
export async function upsertEvent(e: GEvent) {
  const token = await accessToken();
  const body = JSON.stringify({
    id: eventId(e.id),
    summary: e.title,
    description: e.description,
    start: { dateTime: new Date(e.start * 1000).toISOString(), timeZone: "Europe/Warsaw" },
    end: { dateTime: new Date(e.end * 1000).toISOString(), timeZone: "Europe/Warsaw" },
    status: "confirmed",
    transparency: "opaque",
    reminders: { useDefault: true },
  });
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  let res = await fetch(`${base()}/${eventId(e.id)}?sendUpdates=none`, { method: "PUT", headers, body });
  // Wydarzenia jeszcze nie ma (404) albo zostało usunięte (410 przy PUT bywa jako 404): tworzymy je z naszym id.
  if (res.status === 404 || res.status === 410) res = await fetch(`${base()}?sendUpdates=none`, { method: "POST", headers, body });
  // 409: wydarzenie z tym id istnieje jako usunięte – przywracamy przez PUT (status confirmed).
  if (res.status === 409) res = await fetch(`${base()}/${eventId(e.id)}?sendUpdates=none`, { method: "PUT", headers, body });
  if (!res.ok) throw new Error(`Google Calendar zapis: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
}

/** Usunięcie wydarzenia (anulowanie, przepadek, zwrot). Brak wydarzenia (404/410) = już usunięte. */
export async function deleteEvent(bookingId: number) {
  const token = await accessToken();
  const res = await fetch(`${base()}/${eventId(bookingId)}?sendUpdates=none`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error(`Google Calendar usunięcie: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  }
}
