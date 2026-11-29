import { env } from "cloudflare:workers";

/**
 * Produkty. Ceny są w Stripe (Products/Prices); tu tylko price_id z konfiguracji
 * i to, co zakup nadaje. Nazwy i opisy są w Sanity (dokumenty `product`).
 *
 * Jedna lekcja = dwa spotkania (50 min + 30 min) i zawsze z podcastem:
 * - podcast_lesson: podcast wybrany przy zakupie + 1 lekcja,
 * - lesson_package: 4 lekcje + 4 podcasty do wyboru po zakupie,
 * - package_continuation: 3 lekcje + 3 podcasty; tylko w 30 dni po zakupie podcast_lesson
 *   (149 + 400 = 549 zł, czyli cena pakietu).
 */
export const PRODUCTS = {
  podcast: { priceVar: "STRIPE_PRICE_PODCAST", needsPodcast: true, lessons: 0, picks: 0, needsBase: false },
  podcast_lesson: { priceVar: "STRIPE_PRICE_PODCAST_LESSON", needsPodcast: true, lessons: 1, picks: 0, needsBase: false },
  lesson_package: { priceVar: "STRIPE_PRICE_LESSON_PACKAGE", needsPodcast: false, lessons: 4, picks: 4, needsBase: false },
  package_continuation: {
    priceVar: "STRIPE_PRICE_PACKAGE_CONTINUATION",
    needsPodcast: false,
    lessons: 3,
    picks: 3,
    needsBase: true,
  },
} as const;

export type ProductKey = keyof typeof PRODUCTS;

/** Ile dni po zakupie „Podcast + lekcja” można dokupić Kontynuację. */
export const CONTINUATION_DAYS = 30;

export function isProductKey(v: unknown): v is ProductKey {
  return typeof v === "string" && v in PRODUCTS;
}

export function priceId(product: ProductKey): string {
  const id = env[PRODUCTS[product].priceVar];
  if (!id) throw new Error(`Brak ${PRODUCTS[product].priceVar} w konfiguracji`);
  return id;
}
