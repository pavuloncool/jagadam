import { env } from "cloudflare:workers";
import { priceId } from "@/lib/products";
import { getOnSaleIds, getSellablePodcast, isSellable } from "@/lib/sale";
import { getAllPodcasts, type Podcast } from "@/lib/sanity";
import { getPrice } from "@/lib/stripe";

/**
 * Koszyk podcastów z rabatem ilościowym (Etap 9). Tylko podcasty z biblioteki (wystawione, nieposiadane);
 * produkty z lekcjami mają pakiety. Cena liczona wyłącznie po stronie serwera:
 *   rabat(n) = MAX × (1 − e^(−(n − 1) / K)),  cena = round(n × cena podcastu × (1 − rabat(n))) [grosze],
 * MAX i K w konfiguracji (CART_DISCOUNT_MAX = 0,20, CART_DISCOUNT_K = 3). Rabat rośnie z każdym podcastem,
 * coraz wolniej, nigdy powyżej MAX; łączna cena zawsze rośnie. Checkout bez kuponu (price_data), bo jedyne
 * miejsce na rabat w sesji Stripe zostaje dla kodu za polecenie.
 */
export const CART_PRODUCT = "podcast_cart";

function params() {
  const max = Number(env.CART_DISCOUNT_MAX);
  const k = Number(env.CART_DISCOUNT_K);
  if (!(max >= 0 && max < 1) || !(k > 0)) throw new Error("Zła konfiguracja CART_DISCOUNT_MAX / CART_DISCOUNT_K");
  return { max, k };
}

/** Rabat dla n podcastów (ułamek, np. 0,0567). */
export function cartDiscount(n: number) {
  if (n <= 1) return 0;
  const { max, k } = params();
  return max * (1 - Math.exp(-(n - 1) / k));
}

/** Cena koszyka n podcastów po cenie jednostkowej `unit` (grosze). */
export function cartTotal(n: number, unit: number) {
  return Math.round(n * unit * (1 - cartDiscount(n)));
}

export type CartQuote = { podcasts: Podcast[]; unit: number; catalog: number; discount: number; total: number; perItem: number };

/**
 * Koszyk kursanta z wyceną. Pozycje, których nie da się już kupić (zdjęte ze sprzedaży, kupione w innym
 * zakupie), wypadają z koszyka po cichu. `fresh` = pełne sprawdzenie każdego podcastu (przed płatnością).
 */
export async function getCart(userId: string, { fresh = false } = {}): Promise<CartQuote> {
  const [rows, owned, all, onSale, price] = await Promise.all([
    env.DB.prepare("SELECT podcast_id FROM cart_items WHERE user_id = ? ORDER BY added_at").bind(userId).all<{ podcast_id: string }>(),
    env.DB.prepare("SELECT podcast_id FROM entitlements WHERE user_id = ?").bind(userId).all<{ podcast_id: string }>(),
    getAllPodcasts(),
    getOnSaleIds(),
    getPrice(priceId("podcast")),
  ]);
  const has = new Set(owned.results.map((r) => r.podcast_id));
  const byId = new Map(all.map((p) => [p._id, p]));
  let podcasts = rows.results
    .map((r) => byId.get(r.podcast_id))
    .filter((p): p is Podcast => !!p && isSellable(p, onSale) && !has.has(p._id));
  if (fresh) {
    const checked = await Promise.all(podcasts.map((p) => getSellablePodcast(p._id)));
    podcasts = checked.filter((p): p is Podcast => !!p);
  }
  const n = podcasts.length;
  const unit = price.amount;
  const total = cartTotal(n, unit);
  return { podcasts, unit, catalog: n * unit, discount: cartDiscount(n), total, perItem: n ? Math.round(total / n) : 0 };
}

export async function cartCount(userId: string) {
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM cart_items WHERE user_id = ?").bind(userId).first<{ n: number }>();
  return row?.n ?? 0;
}
