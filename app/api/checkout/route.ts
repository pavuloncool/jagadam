import { env } from "cloudflare:workers";
import { getAuth } from "@/lib/auth";
import { hasLevel } from "@/lib/level";
import { holdSlots, releaseDraftStmt } from "@/lib/calendar";
import { PRODUCTS, isProductKey, priceId } from "@/lib/products";
import { getPodcastNumbers } from "@/lib/podcastNumber";
import { chooseSlots, choosePodcasts, pairSlots, parsePairs, parseStarts } from "@/lib/purchaseFlow";
import { creditForCheckout } from "@/lib/referrals";
import { DEFAULT_LOCALE, getT, pick } from "@/lib/sanity";
import { getOrCreateCustomer, stripe } from "@/lib/stripe";

const back = (request: Request, path: string) => Response.redirect(new URL(path, request.url), 303);

/** Sesja Checkout wygasa po 30 min (minimum Stripe); tyle też trzymamy terminy. */
const CHECKOUT_TTL_SEC = 30 * 60 + 60;

/**
 * Formularz z /zakup/[product] (krok 3) → szkic zakupu w D1 + trzymanie terminów → Stripe Checkout.
 * Wszystko sprawdzane od nowa po stronie serwera. Nie nadaje dostępu (robi to tylko webhook).
 */
export async function POST(request: Request) {
  const form = await request.formData();
  const product = String(form.get("product") ?? "");
  if (!isProductKey(product)) return back(request, "/podcasty");
  const cfg = PRODUCTS[product];
  const podcastIds = form.getAll("podcast").map(String);
  const starts = parseStarts(form.getAll("slot"));
  const pairs = parsePairs(form.entries());
  const q = new URLSearchParams();
  podcastIds.forEach((p) => q.append("podcast", p));
  starts.forEach((s) => q.append("slot", String(s)));
  pairs.forEach((v, k) => q.set(`pair_${k}`, v));
  const retry = (error?: string, withSlots = true) => {
    const r = new URLSearchParams(q);
    if (!withSlots) r.delete("slot");
    if (error) r.set("error", error);
    return `/zakup/${product}?${r}`;
  };

  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return back(request, `/logowanie?next=${encodeURIComponent(retry())}`);
  if (!(await hasLevel(session.user.id))) return back(request, retry("purchase.errNoLevel", false));
  if (form.get("consent") !== "on") return back(request, retry("purchase.errConsent"));
  // Pakiet: potwierdzenie, że kolejne terminy kursant wybiera sam spośród dostępnych (Etap 11).
  if (cfg.lessons > 1 && form.get("booking_consent") !== "on") return back(request, retry("purchase.errBookingConsent"));
  const userId = session.user.id;

  const choice = await choosePodcasts(userId, product, podcastIds);
  if (!choice.ok) {
    if (cfg.ownedPodcast) return back(request, "/podcasty?error=purchase.errNotOwned");
    return back(request, cfg.picks > 0 ? `/zakup/${product}` : "/podcasty?error=purchase.errNotForSale");
  }
  const slots = cfg.lessons > 0 ? await chooseSlots(product, starts) : ({ ok: true, slots: [] } as const);
  if (!slots.ok) {
    const err = slots.reason === "calendar" ? "purchase.errCalendar" : slots.reason === "overlap" ? "purchase.errSlotOverlap" : "purchase.errSlotTaken";
    return back(request, retry(err, false));
  }

  const ids = choice.podcasts.map((p) => p._id);
  // Każda lekcja dotyczy jednego podcastu z zakupu (lektor widzi go przy rezerwacji).
  const paired = pairSlots(ids, slots.slots.map((x) => x.start), pairs);
  if (!paired) return back(request, retry("purchase.errPairing"));

  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + CHECKOUT_TTL_SEC;
  const draft = await env.DB.prepare(
    `INSERT INTO checkout_drafts (user_id, product, podcast_ids, lessons, expires_at) VALUES (?, ?, ?, ?, ?) RETURNING id`,
  )
    .bind(userId, product, JSON.stringify(ids), cfg.lessons, expiresAt)
    .first<{ id: number }>();
  if (!draft) throw new Error("Nie udało się zapisać szkicu zakupu");

  // Terminy trzymane na czas płatności; dwie równoległe próby tego samego terminu: przechodzi jedna.
  if (paired.length > 0 && !(await holdSlots(userId, draft.id, paired, expiresAt))) {
    await env.DB.prepare("UPDATE checkout_drafts SET status = 'cancelled' WHERE id = ?").bind(draft.id).run();
    return back(request, retry("purchase.errSlotTaken", false));
  }

  try {
    const [t, numbers] = await Promise.all([getT(DEFAULT_LOCALE, { preview: false }), getPodcastNumbers(ids)]);
    const credit = await creditForCheckout(userId, form.get("credit"));
    const customer = await getOrCreateCustomer(session.user);
    const origin = new URL(request.url).origin;
    const metadata = {
      user_id: userId,
      product,
      draft_id: String(draft.id),
      // Pojedynczy podcast: także w metadanych (opis płatności, zgodność ze starszymi sesjami).
      podcast_id: ids.length === 1 ? ids[0] : null,
      digital_consent_at: String(now),
      // Która zgoda (treści cyfrowe / + usługa lekcji): jej treść idzie w e-mailu z potwierdzeniem.
      consent: cfg.lessons > 0 ? "lessons" : "podcast",
      ...(cfg.lessons > 1 ? { booking_consent_at: String(now) } : {}),
      ...credit?.metadata,
    };
    // Opis płatności w Stripe z numerami podcastów (wyszukiwanie przy reklamacji).
    const description = choice.podcasts
      .map((p) => `${pick(p.title) ?? p._id} · ${t("podcast.id", { id: numbers.get(p._id) ?? p._id })}`)
      .join("; ")
      .slice(0, 500);

    const checkout = await stripe<{ id: string; url: string }>(
      "POST",
      "/checkout/sessions",
      {
        mode: "payment",
        customer,
        client_reference_id: userId,
        line_items: [{ price: priceId(product), quantity: 1 }],
        locale: "pl",
        expires_at: expiresAt,
        // Kod 100 zł za polecenie wybrany na stronie (sprawdzony po stronie serwera). Sesja przyjmuje jeden rabat.
        ...(credit ? { discounts: credit.discounts } : {}),
        // Metody płatności (BLIK, Przelewy24, karty, Apple Pay, Google Pay, Klarna) z ustawień konta Stripe.
        metadata,
        payment_intent_data: { metadata, description },
        custom_text: { submit: { message: t("purchase.checkoutNote") } },
        success_url: `${origin}/zakup/sukces?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}${retry()}`,
      },
      `checkout-draft-${draft.id}`,
    );
    await env.DB.prepare("UPDATE checkout_drafts SET stripe_session_id = ? WHERE id = ?").bind(checkout.id, draft.id).run();
    return Response.redirect(checkout.url, 303);
  } catch (e) {
    // Stripe nie utworzył sesji: zwalniamy terminy od razu.
    await env.DB.batch([
      releaseDraftStmt(draft.id),
      env.DB.prepare("UPDATE checkout_drafts SET status = 'cancelled' WHERE id = ?").bind(draft.id),
    ]);
    throw e;
  }
}
