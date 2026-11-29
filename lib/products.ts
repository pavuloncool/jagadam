import { env } from "cloudflare:workers";

/**
 * Produkty MVP. Ceny są w Stripe (Products/Prices); tu tylko price_id z konfiguracji
 * i to, co zakup nadaje. Nazwy i opisy są w Sanity (dokumenty `product`).
 */
export const PRODUCTS = {
  podcast: { priceVar: "STRIPE_PRICE_PODCAST", needsPodcast: true, lessons: 0, allPodcasts: false },
  podcast_lesson: { priceVar: "STRIPE_PRICE_PODCAST_LESSON", needsPodcast: true, lessons: 1, allPodcasts: false },
  lesson_package: { priceVar: "STRIPE_PRICE_LESSON_PACKAGE", needsPodcast: false, lessons: 4, allPodcasts: true },
} as const;

export type ProductKey = keyof typeof PRODUCTS;

export function isProductKey(v: unknown): v is ProductKey {
  return typeof v === "string" && v in PRODUCTS;
}

export function priceId(product: ProductKey): string {
  const id = env[PRODUCTS[product].priceVar];
  if (!id) throw new Error(`Brak ${PRODUCTS[product].priceVar} w konfiguracji`);
  return id;
}
