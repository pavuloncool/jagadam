import { env } from "cloudflare:workers";
import { getAuth } from "@/lib/auth";
import { PRODUCTS, isProductKey, priceId } from "@/lib/products";
import { getPodcastNumber } from "@/lib/podcastNumber";
import { getSellablePodcast, packageAvailability } from "@/lib/sale";
import { DEFAULT_LOCALE, getT, pick } from "@/lib/sanity";
import { creditForCheckout } from "@/lib/referrals";
import { getOrCreateCustomer, stripe } from "@/lib/stripe";

const back = (request: Request, path: string) => Response.redirect(new URL(path, request.url), 303);

/**
 * Formularz z /zakup/[product] → sesja Stripe Checkout → 303 do Stripe.
 * Nie nadaje dostępu (robi to tylko webhook).
 */
export async function POST(request: Request) {
  const form = await request.formData();
  const product = String(form.get("product") ?? "");
  const podcastId = String(form.get("podcastId") ?? "") || null;
  if (!isProductKey(product)) return back(request, "/podcasty");
  const retry = `/zakup/${product}${podcastId ? `?podcast=${encodeURIComponent(podcastId)}` : ""}`;

  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return back(request, `/logowanie?next=${encodeURIComponent(retry)}`);
  if (form.get("consent") !== "on") return back(request, `${retry}${podcastId ? "&" : "?"}error=purchase.errConsent`);

  const cfg = PRODUCTS[product];
  let podcastTitle: string | null = null;
  if (cfg.needsPodcast) {
    // Tylko podcast wystawiony do sprzedaży (z nagraniem i ćwiczeniami).
    const podcast = podcastId ? await getSellablePodcast(podcastId) : null;
    if (!podcast) return back(request, "/podcasty?error=purchase.errNotForSale");
    podcastTitle = pick(podcast.title) ?? podcast._id;
    // Podcast, który kursant już ma, nie jest do kupienia (także w „Podcast + lekcja”).
    const owned = await env.DB.prepare("SELECT 1 FROM entitlements WHERE user_id = ? AND podcast_id = ?")
      .bind(session.user.id, podcastId)
      .first();
    if (owned) return back(request, "/konto");
  }
  // Pakiety: tylko gdy na poziomie kursanta jest dość podcastów do wyboru (lib/sale.ts).
  if (cfg.picks > 0 && !(await packageAvailability(session.user.id, cfg.picks)).ok) return back(request, retry);

  const t = await getT(DEFAULT_LOCALE, { preview: false });
  const credit = await creditForCheckout(session.user.id, form.get("credit"));
  const customer = await getOrCreateCustomer(session.user);
  const origin = new URL(request.url).origin;
  const metadata = {
    user_id: session.user.id,
    product,
    podcast_id: cfg.needsPodcast ? podcastId : null,
    digital_consent_at: String(Math.floor(Date.now() / 1000)),
    // Która zgoda (treści cyfrowe / + usługa lekcji): jej treść idzie w e-mailu z potwierdzeniem.
    consent: cfg.lessons > 0 ? "lessons" : "podcast",
    ...credit?.metadata,
  };

  const checkout = await stripe<{ url: string }>("POST", "/checkout/sessions", {
    mode: "payment",
    customer,
    client_reference_id: session.user.id,
    line_items: [{ price: priceId(product), quantity: 1 }],
    locale: "pl",
    // Kod 100 zł za polecenie wybrany na stronie (sprawdzony po stronie serwera). Sesja przyjmuje jeden rabat.
    ...(credit ? { discounts: credit.discounts } : {}),
    // Metody płatności (BLIK, Przelewy24, karty, Apple Pay, Google Pay, Klarna) z ustawień konta Stripe.
    metadata,
    // Opis płatności w Stripe z numerem podcastu (wyszukiwanie przy reklamacji).
    payment_intent_data: {
      metadata,
      ...(podcastTitle && podcastId ? { description: `${podcastTitle} · ${t("podcast.id", { id: await getPodcastNumber(podcastId) })}` } : {}),
    },
    custom_text: { submit: { message: t("purchase.checkoutNote") } },
    success_url: `${origin}/zakup/sukces?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}${retry}`,
  });
  return Response.redirect(checkout.url, 303);
}
