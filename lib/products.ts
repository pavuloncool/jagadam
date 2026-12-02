import { env } from "cloudflare:workers";

/**
 * Produkty. Ceny są w Stripe (Products/Prices); tu tylko price_id z konfiguracji
 * i to, co zakup nadaje. Nazwy i opisy są w Sanity (dokumenty `product`).
 *
 * Lekcja = jedno spotkanie z lektorem, 50 minut, zawsze z podcastem:
 * - podcast: jeden podcast z biblioteki,
 * - podcast_lesson: podcast + 1 lekcja (to jest też „lekcja próbna” za pełną cenę),
 * - lesson_package: 4 × (podcast + lekcja),
 * - lesson_package8: 8 × (podcast + lekcja),
 * - lesson_addon: lekcja do podcastu, który kursant już ma (kupiony albo z prezentu; nie demo).
 *   Nie nadaje podcastu, tylko lekcję; samodzielnej lekcji bez podcastu nie ma.
 * `picks` = liczba podcastów wybieranych w ramach produktu (pakiety).
 * `ownedPodcast` = podcast musi być już na koncie (zamiast: nieposiadany i wystawiony do sprzedaży).
 */
export const PRODUCTS = {
  podcast: { priceVar: "STRIPE_PRICE_PODCAST", needsPodcast: true, lessons: 0, picks: 0, ownedPodcast: false },
  podcast_lesson: { priceVar: "STRIPE_PRICE_PODCAST_LESSON", needsPodcast: true, lessons: 1, picks: 0, ownedPodcast: false },
  lesson_package: { priceVar: "STRIPE_PRICE_LESSON_PACKAGE", needsPodcast: false, lessons: 4, picks: 4, ownedPodcast: false },
  lesson_package8: { priceVar: "STRIPE_PRICE_LESSON_PACKAGE8", needsPodcast: false, lessons: 8, picks: 8, ownedPodcast: false },
  lesson_addon: { priceVar: "STRIPE_PRICE_LESSON_ADDON", needsPodcast: true, lessons: 1, picks: 0, ownedPodcast: true },
} as const;

export type ProductKey = keyof typeof PRODUCTS;

/** Pakiety (podcasty i lekcje w liczbie `picks`). */
export const PACKAGES = ["lesson_package", "lesson_package8"] as const satisfies readonly ProductKey[];

export function isProductKey(v: unknown): v is ProductKey {
  return typeof v === "string" && v in PRODUCTS;
}

export function priceId(product: ProductKey): string {
  const id = env[PRODUCTS[product].priceVar];
  if (!id) throw new Error(`Brak ${PRODUCTS[product].priceVar} w konfiguracji`);
  return id;
}
