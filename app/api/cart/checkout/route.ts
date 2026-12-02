import { env } from "cloudflare:workers";
import { getAuth } from "@/lib/auth";
import { hasLevel } from "@/lib/level";
import { CART_PRODUCT, getCart } from "@/lib/cart";
import { getPodcastNumbers } from "@/lib/podcastNumber";
import { creditForCheckout } from "@/lib/referrals";
import { DEFAULT_LOCALE, getProduct, getT, pick } from "@/lib/sanity";
import { getOrCreateCustomer, stripe } from "@/lib/stripe";

const back = (request: Request, path: string) => Response.redirect(new URL(path, request.url), 303);
const CHECKOUT_TTL_SEC = 30 * 60 + 60;

/**
 * Koszyk → Stripe Checkout z jedną pozycją (price_data: cena po rabacie liczona na serwerze, lista numerów
 * podcastów w opisie). Bez kuponu: jedyne miejsce na rabat w sesji zostaje dla kodu za polecenie.
 * Podcasty z koszyka zapisujemy w szkicu zakupu (checkout_drafts); nadaje je webhook.
 */
export async function POST(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return back(request, "/logowanie?next=%2Fkoszyk");
  if (!(await hasLevel(session.user.id))) return back(request, "/koszyk?error=purchase.errNoLevel");
  const form = await request.formData();
  if (form.get("consent") !== "on") return back(request, "/koszyk?error=purchase.errConsent");
  const userId = session.user.id;

  const cart = await getCart(userId, { fresh: true });
  if (cart.podcasts.length === 0) return back(request, "/koszyk");
  const ids = cart.podcasts.map((p) => p._id);
  const now = Math.floor(Date.now() / 1000);
  const draft = await env.DB.prepare(
    `INSERT INTO checkout_drafts (user_id, product, podcast_ids, amount, catalog_amount, expires_at)
     VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
  )
    .bind(userId, CART_PRODUCT, JSON.stringify(ids), cart.total, cart.catalog, now + CHECKOUT_TTL_SEC)
    .first<{ id: number }>();
  if (!draft) throw new Error("Nie udało się zapisać szkicu zakupu");

  const [t, product, numbers] = await Promise.all([
    getT(DEFAULT_LOCALE, { preview: false }),
    getProduct(CART_PRODUCT),
    getPodcastNumbers(ids),
  ]);
  const credit = await creditForCheckout(userId, form.get("credit"));
  const customer = await getOrCreateCustomer(session.user);
  const origin = new URL(request.url).origin;
  const metadata = {
    user_id: userId,
    product: CART_PRODUCT,
    draft_id: String(draft.id),
    digital_consent_at: String(now),
    consent: "podcast",
    ...credit?.metadata,
  };
  const list = cart.podcasts.map((p) => `${pick(p.title) ?? p._id} (${numbers.get(p._id) ?? p._id})`).join("; ");
  const checkout = await stripe<{ id: string; url: string }>(
    "POST",
    "/checkout/sessions",
    {
      mode: "payment",
      customer,
      client_reference_id: userId,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "pln",
            unit_amount: cart.total,
            product_data: {
              name: `${pick(product?.name) ?? t("cart.title")} (${ids.length})`,
              description: list.slice(0, 500),
            },
          },
        },
      ],
      locale: "pl",
      expires_at: now + CHECKOUT_TTL_SEC,
      ...(credit ? { discounts: credit.discounts } : {}),
      metadata,
      payment_intent_data: { metadata, description: list.slice(0, 500) },
      custom_text: { submit: { message: t("purchase.checkoutNote") } },
      success_url: `${origin}/zakup/sukces?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/koszyk`,
    },
    `checkout-draft-${draft.id}`,
  );
  await env.DB.prepare("UPDATE checkout_drafts SET stripe_session_id = ? WHERE id = ?").bind(checkout.id, draft.id).run();
  return Response.redirect(checkout.url, 303);
}
