import { env } from "cloudflare:workers";
import { getAuth } from "@/lib/auth";
import { hasLevel } from "@/lib/level";
import { getOfferByToken, isOfferToken, OFFER_PRODUCT } from "@/lib/offers";
import { getProduct, DEFAULT_LOCALE, getT, pick } from "@/lib/sanity";
import { creditForCheckout } from "@/lib/referrals";
import { getOrCreateCustomer, stripe } from "@/lib/stripe";

const back = (request: Request, path: string) => Response.redirect(new URL(path, request.url), 303);

/**
 * Oferta indywidualna → Stripe Checkout z jednorazową ceną (price_data, kwota z oferty).
 * Przypina ofertę do konta, które pierwsze przeszło do płatności. Niczego nie nadaje (robi to webhook).
 */
export async function POST(request: Request) {
  const form = await request.formData();
  const token = String(form.get("token") ?? "");
  if (!isOfferToken(token)) return back(request, "/");
  const self = `/oferta/${token}`;

  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return back(request, `/logowanie?next=${encodeURIComponent(self)}`);
  if (!(await hasLevel(session.user.id))) return back(request, `${self}?error=purchase.errNoLevel`);
  if (form.get("consent") !== "on") return back(request, `${self}?error=purchase.errConsent`);

  // Atomowo: oferta aktywna i wolna albo już przypięta do tego konta.
  const bound = await env.DB.prepare(
    `UPDATE offers SET user_id = ?1 WHERE token = ?2 AND status = 'sent' AND (user_id IS NULL OR user_id = ?1)`,
  )
    .bind(session.user.id, token)
    .run();
  if (bound.meta.changes !== 1) return back(request, self);
  const offer = await getOfferByToken(token);
  if (!offer) return back(request, "/");

  const [t, product] = await Promise.all([getT(DEFAULT_LOCALE, { preview: false }), getProduct(OFFER_PRODUCT)]);
  const credit = await creditForCheckout(session.user.id, form.get("credit"));
  const customer = await getOrCreateCustomer(session.user);
  const origin = new URL(request.url).origin;
  const metadata = {
    user_id: session.user.id,
    product: OFFER_PRODUCT,
    offer_id: String(offer.id),
    digital_consent_at: String(Math.floor(Date.now() / 1000)),
    consent: offer.lessons > 0 ? "lessons" : "podcast",
    ...credit?.metadata,
  };

  const checkout = await stripe<{ url: string }>("POST", "/checkout/sessions", {
    mode: "payment",
    customer,
    client_reference_id: session.user.id,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "pln",
          unit_amount: offer.amount_pln,
          product_data: { name: pick(product?.name) ?? t("offer.title") },
        },
      },
    ],
    locale: "pl",
    // Kod 100 zł za polecenie wybrany na stronie (sprawdzony po stronie serwera). Sesja przyjmuje jeden rabat.
    ...(credit ? { discounts: credit.discounts } : {}),
    metadata,
    payment_intent_data: { metadata },
    custom_text: { submit: { message: t("purchase.checkoutNote") } },
    success_url: `${origin}/zakup/sukces?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}${self}`,
  });
  return Response.redirect(checkout.url, 303);
}
