import { env } from "cloudflare:workers";

/** Minimalny klient Stripe REST (fetch + Web Crypto), bez pakietu `stripe`. */

const API = "https://api.stripe.com/v1";

type Params = Record<string, unknown>;

/** Spłaszcza zagnieżdżone obiekty do formatu Stripe: a[b][0][c]=… */
function encode(params: Params, prefix = "", out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) {
      v.forEach((item, i) =>
        typeof item === "object" ? encode(item as Params, `${key}[${i}]`, out) : out.append(`${key}[${i}]`, String(item)),
      );
    } else if (typeof v === "object") {
      encode(v as Params, key, out);
    } else {
      out.append(key, String(v));
    }
  }
  return out;
}

export class StripeError extends Error {
  constructor(
    public status: number,
    public body: string,
  ) {
    super(`Stripe ${status}`);
  }
}

export async function stripe<T = Record<string, unknown>>(
  method: "GET" | "POST",
  path: string,
  params: Params = {},
  idempotencyKey?: string,
): Promise<T> {
  if (!env.STRIPE_SECRET_KEY) throw new Error("Brak STRIPE_SECRET_KEY");
  const qs = encode(params).toString();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
  };
  if (method === "POST") headers["Content-Type"] = "application/x-www-form-urlencoded";
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  const res = await fetch(`${API}${path}${method === "GET" && qs ? `?${qs}` : ""}`, {
    method,
    headers,
    body: method === "POST" ? qs : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new StripeError(res.status, text.slice(0, 500));
  return JSON.parse(text) as T;
}

// --- Ceny (do wyświetlania; źródłem prawdy jest Stripe) -------------------------------

const priceCache = new Map<string, { at: number; amount: number; currency: string }>();

export async function getPrice(priceId: string) {
  const hit = priceCache.get(priceId);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit;
  const p = await stripe<{ unit_amount: number; currency: string }>("GET", `/prices/${priceId}`);
  const v = { at: Date.now(), amount: p.unit_amount, currency: p.currency };
  priceCache.set(priceId, v);
  return v;
}

/** „49 zł” dla pełnych złotych, „303,88 zł” z groszami (zwroty, rabat koszyka). */
export function formatPLN(grosze: number) {
  const whole = grosze % 100 === 0;
  return new Intl.NumberFormat("pl-PL", {
    style: "currency",
    currency: "PLN",
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(grosze / 100);
}

// --- Klient Stripe przypięty do konta ------------------------------------------------

export async function getOrCreateCustomer(user: { id: string; email: string; name: string }) {
  const row = await env.DB.prepare("SELECT stripeCustomerId FROM users WHERE id = ?")
    .bind(user.id)
    .first<{ stripeCustomerId: string | null }>();
  if (row?.stripeCustomerId) return row.stripeCustomerId;
  // Idempotency-Key: dwa równoległe kliknięcia nie utworzą dwóch klientów.
  const c = await stripe<{ id: string }>(
    "POST",
    "/customers",
    { email: user.email, name: user.name, metadata: { user_id: user.id }, preferred_locales: ["pl"] },
    `customer-${user.id}`,
  );
  await env.DB.prepare("UPDATE users SET stripeCustomerId = ? WHERE id = ? AND stripeCustomerId IS NULL")
    .bind(c.id, user.id)
    .run();
  return c.id;
}

// --- Webhooki ------------------------------------------------------------------------

const enc = new TextEncoder();

function hex(buf: ArrayBuffer) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Weryfikacja nagłówka Stripe-Signature (t=…, v1=…) z tolerancją 5 minut. */
export async function verifyStripeSignature(payload: string, header: string | null, secret: string, toleranceSec = 300) {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(",").map((p) => {
      const i = p.indexOf("=");
      return [p.slice(0, i), p.slice(i + 1)];
    }),
  );
  const t = Number(parts.t);
  const signatures = header
    .split(",")
    .filter((p) => p.startsWith("v1="))
    .map((p) => p.slice(3));
  if (!Number.isFinite(t) || signatures.length === 0) return false;
  if (Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const expected = hex(await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${payload}`)));
  return signatures.some((s) => timingSafeEqual(s, expected));
}
