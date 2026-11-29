import { env, waitUntil } from "cloudflare:workers";
import { sendTemplateEmail } from "@/lib/email";
import { PRODUCTS, isProductKey } from "@/lib/products";
import { getAllPodcasts, getProduct, pick } from "@/lib/sanity";
import { formatPLN } from "@/lib/stripe";

/**
 * Nadawanie i cofanie dostępu. Wywoływane WYŁĄCZNIE z webhooka Stripe.
 * Idempotencja: event.id w stripe_events + unikalny stripe_session_id w purchases;
 * wszystko w jednym batchu D1 (transakcja), więc albo cały zakup, albo nic.
 */

type CheckoutSession = {
  id: string;
  payment_status: "paid" | "unpaid" | "no_payment_required";
  payment_intent: string | null;
  amount_total: number | null;
  client_reference_id: string | null;
  metadata: Record<string, string>;
};

type Charge = { id: string; payment_intent: string | null; refunded: boolean; amount: number; amount_refunded: number };

export type HandleResult = "processed" | "duplicate" | "ignored";

const recordEvent = (id: string, type: string) =>
  env.DB.prepare("INSERT INTO stripe_events (event_id, type) VALUES (?, ?)").bind(id, type);

async function seen(eventId: string) {
  return !!(await env.DB.prepare("SELECT 1 FROM stripe_events WHERE event_id = ?").bind(eventId).first());
}

/** Zapis samego eventu (np. płatność asynchroniczna jeszcze nieopłacona). Duplikat po cichu ignorujemy. */
async function recordOnly(eventId: string, type: string): Promise<HandleResult> {
  await env.DB.prepare("INSERT OR IGNORE INTO stripe_events (event_id, type) VALUES (?, ?)").bind(eventId, type).run();
  return "ignored";
}

export async function fulfillCheckout(eventId: string, type: string, s: CheckoutSession): Promise<HandleResult> {
  if (await seen(eventId)) return "duplicate";
  // BLIK/P24 mogą być asynchroniczne: wtedy nadajemy dopiero przy async_payment_succeeded.
  if (s.payment_status !== "paid") return recordOnly(eventId, type);

  const exists = await env.DB.prepare("SELECT 1 FROM purchases WHERE stripe_session_id = ?").bind(s.id).first();
  if (exists) return recordOnly(eventId, type);

  const userId = s.metadata.user_id ?? s.client_reference_id;
  const product = s.metadata.product;
  if (!userId || !isProductKey(product)) {
    console.error("[stripe] sesja bez user_id/product", s.id);
    return recordOnly(eventId, type);
  }
  const cfg = PRODUCTS[product];

  let podcastIds: string[] = [];
  if (cfg.allPodcasts) podcastIds = (await getAllPodcasts()).filter((p) => !p.isDemo).map((p) => p._id);
  else if (cfg.needsPodcast && s.metadata.podcast_id) podcastIds = [s.metadata.podcast_id];

  const consentAt = Number(s.metadata.digital_consent_at) || null;
  const purchaseId = `(SELECT id FROM purchases WHERE stripe_session_id = ?)`;

  const stmts = [
    recordEvent(eventId, type),
    env.DB.prepare(
      `INSERT INTO purchases (user_id, stripe_session_id, stripe_payment_intent, product_type, amount_pln, status,
                              podcast_id, lessons_granted, digital_consent_at)
       VALUES (?, ?, ?, ?, ?, 'paid', ?, ?, ?)`,
    ).bind(
      userId,
      s.id,
      s.payment_intent,
      product,
      s.amount_total ?? 0,
      cfg.needsPodcast ? (s.metadata.podcast_id ?? null) : null,
      cfg.lessons,
      consentAt,
    ),
    // Prezent lub demo zamienia się w zakup (odebranie prezentu nie zabierze opłaconego dostępu).
    ...podcastIds.map((pid) =>
      env.DB.prepare(
        `INSERT INTO entitlements (user_id, podcast_id, source, purchase_id) VALUES (?, ?, 'purchase', ${purchaseId})
         ON CONFLICT(user_id, podcast_id) DO UPDATE SET source = 'purchase', purchase_id = excluded.purchase_id
         WHERE entitlements.source != 'purchase'`,
      ).bind(userId, pid, s.id),
    ),
  ];
  if (cfg.lessons > 0) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO lesson_balance (user_id, lessons_total) VALUES (?, ?)
         ON CONFLICT(user_id) DO UPDATE SET lessons_total = lessons_total + excluded.lessons_total, updated_at = unixepoch()`,
      ).bind(userId, cfg.lessons),
    );
  }

  try {
    await env.DB.batch(stmts);
  } catch (e) {
    // Wyścig dwóch eventów tej samej sesji: drugi batch odbija się od UNIQUE i nic nie zmienia.
    if (await seen(eventId)) return "duplicate";
    const raced = await env.DB.prepare("SELECT 1 FROM purchases WHERE stripe_session_id = ?").bind(s.id).first();
    if (raced) return recordOnly(eventId, type);
    throw e;
  }

  waitUntil(sendConfirmation(userId, product, s.amount_total ?? 0).catch((e) => console.error("[stripe] e-mail", e)));
  return "processed";
}

async function sendConfirmation(userId: string, product: string, amount: number) {
  const user = await env.DB.prepare("SELECT name, email FROM users WHERE id = ?")
    .bind(userId)
    .first<{ name: string; email: string }>();
  if (!user) return;
  const p = await getProduct(product);
  await sendTemplateEmail("purchase.confirmation", user.email, {
    name: user.name,
    product: pick(p?.name) ?? product,
    amount: formatPLN(amount),
    url: `${env.BETTER_AUTH_URL}/konto`,
  });
}

/** Pełny zwrot (charge.refunded) cofa dostęp z tego zakupu i odejmuje nadane lekcje. */
export async function refundCharge(eventId: string, type: string, charge: Charge): Promise<HandleResult> {
  if (await seen(eventId)) return "duplicate";
  if (!charge.refunded || !charge.payment_intent) return recordOnly(eventId, type); // zwrot częściowy: bez zmian

  const purchase = await env.DB.prepare(
    "SELECT id, user_id, lessons_granted FROM purchases WHERE stripe_payment_intent = ? AND status = 'paid'",
  )
    .bind(charge.payment_intent)
    .first<{ id: number; user_id: string; lessons_granted: number }>();
  if (!purchase) return recordOnly(eventId, type);

  const stmts = [
    recordEvent(eventId, type),
    env.DB.prepare("UPDATE purchases SET status = 'refunded', refunded_at = unixepoch() WHERE id = ?").bind(purchase.id),
    env.DB.prepare("DELETE FROM entitlements WHERE purchase_id = ? AND source = 'purchase'").bind(purchase.id),
  ];
  if (purchase.lessons_granted > 0) {
    // Lekcji już odbytych nie da się „oddać”: saldo nie spada poniżej wykorzystanych.
    stmts.push(
      env.DB.prepare(
        `UPDATE lesson_balance SET lessons_total = MAX(lessons_used, lessons_total - ?), updated_at = unixepoch()
         WHERE user_id = ?`,
      ).bind(purchase.lessons_granted, purchase.user_id),
    );
  }
  try {
    await env.DB.batch(stmts);
  } catch (e) {
    if (await seen(eventId)) return "duplicate";
    throw e;
  }
  return "processed";
}
