import { env } from "cloudflare:workers";

/**
 * Flow 5: „Podcasty i lekcje specjalnie dla Ciebie”.
 * Zapytanie z formularza (leads) → admin tworzy ofertę z ceną (offers) → link /oferta/<token>
 * → logowanie lub rejestracja → Stripe Checkout (price_data) → webhook nadaje to, co w ofercie.
 * Oferta jest przypięta do konta, które pierwsze przeszło do płatności; opłacić można ją raz.
 */

/** Typ zakupu w purchases.product_type (nie ma ceny w Stripe: kwota jest w ofercie). */
export const OFFER_PRODUCT = "custom_offer";

export const LEAD_LEVELS = ["A2", "B1", "B2", "C1", "unknown"] as const;
export const LEAD_MAX_COUNT = 50;
/** Najwyżej tyle zapytań z jednego adresu na dobę (ochrona skrzynki przed spamem obok Turnstile). */
export const LEAD_DAILY_LIMIT = 3;

/** Ceny „od” z CLAUDE.md (rozdz. 3) — tylko podpowiedź dla admina przy wycenie, w groszach. */
export const OFFER_FROM_PODCAST = 9900;
export const OFFER_FROM_PODCAST_LESSON = 19900;

/** Każda lekcja jest z podcastem: lekcje × 199 zł + podcasty bez lekcji × 99 zł. */
export function suggestedMinimum(podcasts: number, lessons: number) {
  return lessons * OFFER_FROM_PODCAST_LESSON + Math.max(0, podcasts - lessons) * OFFER_FROM_PODCAST;
}

export type Lead = {
  id: number;
  email: string;
  name: string | null;
  goal: string | null;
  industry: string | null;
  level: string | null;
  podcasts_count: number | null;
  lessons_count: number | null;
  message: string | null;
  status: string;
  user_id: string | null;
  privacy_version: string | null;
  kind: "offer" | "level";
  phone: string | null;
  contact_pref: string | null;
  created_at: number;
};

export type Offer = {
  id: number;
  lead_id: number | null;
  token: string;
  email: string;
  amount_pln: number;
  lessons: number;
  podcast_ids: string;
  custom_podcasts: number;
  /** Ważność lekcji z oferty w miesiącach (lib/validity.ts). */
  validity_months: number;
  /** Start okna lekcji (pierwszy dostarczony podcast na zamówienie); NULL = jeszcze nie. */
  window_started_at: number | null;
  note: string | null;
  status: "sent" | "paid" | "cancelled" | "refunded";
  user_id: string | null;
  purchase_id: number | null;
  created_at: number;
  paid_at: number | null;
};

export function offerPodcastIds(o: Pick<Offer, "podcast_ids">): string[] {
  try {
    const v = JSON.parse(o.podcast_ids);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** 32 znaki base64url (192 bity): link nie do zgadnięcia. */
export function newOfferToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function isOfferToken(v: unknown): v is string {
  return typeof v === "string" && /^[A-Za-z0-9_-]{32}$/.test(v);
}

export function getOfferByToken(token: string) {
  return env.DB.prepare("SELECT * FROM offers WHERE token = ?").bind(token).first<Offer>();
}

export function getOffer(id: number) {
  return env.DB.prepare("SELECT * FROM offers WHERE id = ?").bind(id).first<Offer>();
}

export function offerUrl(token: string) {
  return `${env.BETTER_AUTH_URL}/oferta/${token}`;
}

/** Co zawiera oferta, w punktach (strona oferty, e-mail, panel). Teksty z Sanity. */
export function offerItems(
  t: (key: string, vars?: Record<string, string | number>) => string,
  o: Pick<Offer, "lessons" | "custom_podcasts" | "podcast_ids" | "validity_months">,
  titles: Map<string, string>,
) {
  const items: string[] = [];
  if (o.lessons > 0) {
    items.push(
      t("offer.item.lessons", { n: o.lessons }),
      t(o.custom_podcasts > 0 ? "offer.item.validityDelivery" : "offer.item.validity", { months: o.validity_months }),
    );
  }
  if (o.custom_podcasts > 0) items.push(t("offer.item.custom", { n: o.custom_podcasts }));
  for (const id of offerPodcastIds(o)) items.push(t("offer.item.podcast", { title: titles.get(id) ?? id }));
  return items;
}

/**
 * Podcasty na zamówienie przypisane do opłaconej oferty: dostępy z `purchase_id` oferty
 * spoza podcastów z biblioteki (`podcast_ids`). Jedna reguła dla panelu i „Moje konto”.
 * Wymaga aliasu `o` dla tabeli offers.
 */
export const CUSTOM_ENT_WHERE = `e.purchase_id = o.purchase_id AND e.source = 'purchase'
  AND e.podcast_id NOT IN (SELECT value FROM json_each(o.podcast_ids))`;
export const DELIVERED_COUNT_SQL = `(SELECT COUNT(*) FROM entitlements e WHERE ${CUSTOM_ENT_WHERE})`;

export type UserOffer = Offer & { ready: string[] };

/** Opłacone (i niezwrócone) oferty konta, od najnowszej, z listą gotowych podcastów na zamówienie. */
export async function listUserOffers(userId: string): Promise<UserOffer[]> {
  const { results } = await env.DB.prepare(
    `SELECT o.*, (SELECT json_group_array(e.podcast_id) FROM entitlements e WHERE ${CUSTOM_ENT_WHERE}) AS ready_json
     FROM offers o JOIN purchases p ON p.id = o.purchase_id
     WHERE o.user_id = ? AND o.status = 'paid' AND p.status = 'paid'
     ORDER BY o.paid_at DESC, o.id DESC`,
  )
    .bind(userId)
    .all<Offer & { ready_json: string }>();
  return results.map(({ ready_json, ...o }) => {
    let ready: string[] = [];
    try {
      const v = JSON.parse(ready_json);
      if (Array.isArray(v)) ready = v.filter((x): x is string => typeof x === "string");
    } catch {}
    return { ...o, ready };
  });
}

/** Najnowsza oferta czekająca na płatność: przypięta do konta albo wysłana na jego adres (i nieprzypięta do innego). */
export function getPendingOffer(userId: string, email: string) {
  return env.DB.prepare(
    `SELECT token, created_at FROM offers
     WHERE status = 'sent' AND (user_id = ? OR (user_id IS NULL AND lower(email) = lower(?)))
     ORDER BY created_at DESC, id DESC LIMIT 1`,
  )
    .bind(userId, email)
    .first<{ token: string; created_at: number }>();
}
