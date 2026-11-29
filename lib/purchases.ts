import { env, waitUntil } from "cloudflare:workers";
import { sendTemplateEmail } from "@/lib/email";
import { getOffer, OFFER_PRODUCT, offerPodcastIds } from "@/lib/offers";
import { CONTINUATION_DAYS, PRODUCTS, isProductKey } from "@/lib/products";
import {
  REFERRAL_PRODUCTS,
  REFERRAL_REFUND_DAYS,
  REFERRAL_WINDOW_DAYS,
  referralThreshold,
  rewardCode,
} from "@/lib/referrals";
import { getPodcast, getProduct, pick } from "@/lib/sanity";
import { formatDate } from "@/lib/format";
import { formatPLN } from "@/lib/stripe";

/**
 * Nadawanie i cofanie dostępu. Wywoływane WYŁĄCZNIE z webhooka Stripe (poza wyborem podcastu z pakietu).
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

export type HandleResult = "processed" | "duplicate" | "ignored" | "needs_review";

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

// --- Kontynuacja pakietu -------------------------------------------------------------

export type ContinuationBase = { id: number; expiresAt: number };

/**
 * Zakup „Podcast + lekcja”, na podstawie którego można dokupić Kontynuację:
 * najstarszy opłacony, z ostatnich 30 dni, bez opłaconej Kontynuacji.
 */
export async function getContinuationBase(userId: string): Promise<ContinuationBase | null> {
  const row = await env.DB.prepare(
    `SELECT p.id, p.created_at FROM purchases p
     WHERE p.user_id = ? AND p.product_type = 'podcast_lesson' AND p.status = 'paid'
       AND p.created_at > unixepoch() - ?
       AND NOT EXISTS (SELECT 1 FROM purchases c WHERE c.base_purchase_id = p.id AND c.status = 'paid')
     ORDER BY p.created_at ASC LIMIT 1`,
  )
    .bind(userId, CONTINUATION_DAYS * 86400)
    .first<{ id: number; created_at: number }>();
  return row ? { id: row.id, expiresAt: row.created_at + CONTINUATION_DAYS * 86400 } : null;
}

// --- Realizacja zakupu ---------------------------------------------------------------

type Grant = {
  podcastIds: string[];
  /** purchases.podcast_id: podcast wybrany przy zakupie (produkty z biblioteki). */
  podcastIdCol: string | null;
  lessons: number;
  picks: number;
  baseId: number | null;
  offerId: number | null;
  offerInactive?: boolean;
};

/** Co nadaje sesja: produkt z cennika (PRODUCTS) albo oferta indywidualna (offers). */
async function resolveGrant(product: string, s: CheckoutSession): Promise<Grant | null> {
  if (product === OFFER_PRODUCT) {
    const offer = await getOffer(Number(s.metadata.offer_id));
    if (!offer) return null;
    return {
      podcastIds: offerPodcastIds(offer),
      podcastIdCol: null,
      lessons: offer.lessons,
      picks: 0,
      baseId: null,
      offerId: offer.id,
      offerInactive: offer.status === "cancelled" || offer.status === "refunded",
    };
  }
  if (!isProductKey(product)) return null;
  const cfg = PRODUCTS[product];
  const podcastId = cfg.needsPodcast ? (s.metadata.podcast_id ?? null) : null;
  return {
    podcastIds: podcastId ? [podcastId] : [],
    podcastIdCol: podcastId,
    lessons: cfg.lessons,
    picks: cfg.picks,
    baseId: cfg.needsBase ? Number(s.metadata.base_purchase_id) || null : null,
    offerId: null,
  };
}

export async function fulfillCheckout(eventId: string, type: string, s: CheckoutSession): Promise<HandleResult> {
  if (await seen(eventId)) return "duplicate";
  // BLIK/P24 mogą być asynchroniczne: wtedy nadajemy dopiero przy async_payment_succeeded.
  if (s.payment_status !== "paid") return recordOnly(eventId, type);

  const exists = await env.DB.prepare("SELECT 1 FROM purchases WHERE stripe_session_id = ?").bind(s.id).first();
  if (exists) return recordOnly(eventId, type);

  const userId = s.metadata.user_id ?? s.client_reference_id;
  const product = s.metadata.product;
  if (!userId || !(isProductKey(product) || product === OFFER_PRODUCT)) {
    console.error("[stripe] sesja bez user_id/product", s.id);
    return recordOnly(eventId, type);
  }
  // Sesja dla konta, którego tu nie ma (np. utworzona w środowisku lokalnym): potwierdzamy event,
  // żeby Stripe nie ponawiał go w nieskończoność, i zostawiamy ślad w logu.
  const userExists = await env.DB.prepare("SELECT 1 FROM users WHERE id = ?").bind(userId).first();
  if (!userExists) {
    console.error("[stripe] sesja dla nieistniejącego konta", s.id, userId);
    return recordOnly(eventId, type);
  }
  const grant = await resolveGrant(product, s);
  if (!grant) {
    console.error("[stripe] sesja z nieznaną ofertą", s.id);
    return recordOnly(eventId, type);
  }
  const { podcastIds, lessons, picks, baseId, offerId } = grant;
  const consentAt = Number(s.metadata.digital_consent_at) || null;
  const purchaseId = `(SELECT id FROM purchases WHERE stripe_session_id = ?)`;

  const insertPurchase = (status: "paid" | "needs_review", lessonsGranted: number) =>
    env.DB.prepare(
      `INSERT INTO purchases (user_id, stripe_session_id, stripe_payment_intent, product_type, amount_pln, status,
                              podcast_id, lessons_granted, digital_consent_at, base_purchase_id, offer_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(userId, s.id, s.payment_intent, product, s.amount_total ?? 0, status,
      grant.podcastIdCol, lessonsGranted, consentAt, baseId, offerId);

  const review = async () => {
    await env.DB.batch([recordEvent(eventId, type), insertPurchase("needs_review", 0)]);
    waitUntil(notifyAdmin(userId, product, s).catch((err) => console.error("[stripe] admin e-mail", err)));
    return "needs_review" as const;
  };
  // Oferta anulowana przez admina, a mimo to opłacona (sesja Checkout otwarta wcześniej): decyduje admin.
  if (grant.offerInactive) return review();

  const stmts = [recordEvent(eventId, type), insertPurchase("paid", lessons)];
  for (const podcastId of podcastIds) {
    // Prezent lub demo zamienia się w zakup (odebranie prezentu nie zabierze opłaconego dostępu).
    stmts.push(
      env.DB.prepare(
        `INSERT INTO entitlements (user_id, podcast_id, source, purchase_id) VALUES (?, ?, 'purchase', ${purchaseId})
         ON CONFLICT(user_id, podcast_id) DO UPDATE SET source = 'purchase', purchase_id = excluded.purchase_id
         WHERE entitlements.source != 'purchase'`,
      ).bind(userId, podcastId, s.id),
    );
  }
  if (picks > 0) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO podcast_picks (purchase_id, user_id, picks_total) VALUES (${purchaseId}, ?, ?)`,
      ).bind(s.id, userId, picks),
    );
  }
  if (lessons > 0) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO lesson_balance (user_id, lessons_total) VALUES (?, ?)
         ON CONFLICT(user_id) DO UPDATE SET lessons_total = lessons_total + excluded.lessons_total, updated_at = unixepoch()`,
      ).bind(userId, lessons),
      env.DB.prepare(
        `INSERT INTO lesson_ledger (user_id, kind, delta_total, purchase_id) VALUES (?, 'purchase', ?, ${purchaseId})`,
      ).bind(userId, lessons, s.id),
    );
  }
  if (offerId) {
    stmts.push(
      env.DB.prepare(
        `UPDATE offers SET status = 'paid', user_id = ?, purchase_id = ${purchaseId}, paid_at = unixepoch() WHERE id = ?`,
      ).bind(userId, s.id, offerId),
      env.DB.prepare(
        "UPDATE leads SET status = 'paid' WHERE id = (SELECT lead_id FROM offers WHERE id = ?)",
      ).bind(offerId),
    );
  }

  // Nagroda za polecenie: ten sam batch co zakup, więc powstaje tylko razem z nim.
  const rewardIdx = await addReferralReward(stmts, userId, product, s.id);

  let results: D1Result[];
  try {
    results = await env.DB.batch(stmts);
  } catch (e) {
    // Wyścig dwóch eventów tej samej sesji: drugi batch odbija się od UNIQUE i nic nie zmienia.
    if (await seen(eventId)) return "duplicate";
    const raced = await env.DB.prepare("SELECT 1 FROM purchases WHERE stripe_session_id = ?").bind(s.id).first();
    if (raced) return recordOnly(eventId, type);
    // Druga opłacona Kontynuacja na ten sam zakup (np. dwie równoległe sesje Checkout):
    // zapisujemy płatność do ręcznej decyzji, niczego nie nadajemy.
    // To samo dla drugiej płatności za jedną ofertę.
    if ((baseId && String(e).includes("base_purchase_id")) || (offerId && String(e).includes("offer_id"))) {
      return review();
    }
    throw e;
  }

  waitUntil(sendConfirmation(userId, product, s.amount_total ?? 0).catch((e) => console.error("[stripe] e-mail", e)));
  waitUntil(
    notifyNewPurchase(userId, product, s.amount_total ?? 0, lessons).catch((e) => console.error("[stripe] admin e-mail", e)),
  );
  if (rewardIdx !== null && results[rewardIdx].meta.changes === 1) {
    waitUntil(sendRewardEmail(userId).catch((e) => console.error("[referral] e-mail", e)));
  }
  return "processed";
}

/**
 * Dokłada do batcha wpis nagrody dla ambasadora, jeśli polecona osoba w 30 dni od rejestracji
 * kupiła pakiet albo Kontynuację (po typie produktu) albo podcasty za łącznie ≥ progu.
 * Warunki sprawdza sam SQL w chwili zapisu (po wstawieniu bieżącego zakupu, więc liczy się też on).
 * UNIQUE(referee_id) + DO NOTHING: jedna polecona osoba daje najwyżej jedną nagrodę.
 * Zwraca indeks instrukcji w batchu albo null, gdy konto nie jest polecone.
 */
async function addReferralReward(stmts: D1PreparedStatement[], userId: string, product: string, sessionId: string) {
  const ref = await env.DB.prepare(
    `SELECT a.referralCode AS code FROM users u JOIN users a ON a.id = u.referredByUserId
     WHERE u.id = ? AND u.referredAt IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM referral_rewards r WHERE r.referee_id = u.id)`,
  )
    .bind(userId)
    .first<{ code: string | null }>();
  if (!ref) return null;
  const byProduct = (REFERRAL_PRODUCTS as readonly string[]).includes(product) ? 1 : 0;
  stmts.push(
    env.DB.prepare(
      `INSERT INTO referral_rewards (ambassador_id, referee_id, code, purchase_id, expires_at)
       SELECT u.referredByUserId, u.id, ?, (SELECT id FROM purchases WHERE stripe_session_id = ?), unixepoch('now', '+3 months')
       FROM users u
       WHERE u.id = ? AND u.referredByUserId IS NOT NULL AND u.referredAt IS NOT NULL
         AND unixepoch() <= unixepoch(u.referredAt) + ?
         AND (? = 1 OR (SELECT COALESCE(SUM(p.amount_pln), 0) FROM purchases p
                        WHERE p.user_id = u.id AND p.product_type = 'podcast' AND p.status = 'paid'
                          AND p.created_at >= unixepoch(u.referredAt)) >= ?)
       ON CONFLICT(referee_id) DO NOTHING`,
    ).bind(rewardCode(ref.code), sessionId, userId, REFERRAL_WINDOW_DAYS * 86400, byProduct, referralThreshold()),
  );
  return stmts.length - 1;
}

async function sendRewardEmail(refereeId: string) {
  const row = await env.DB.prepare(
    `SELECT r.code, r.expires_at, a.name, a.email, u.name AS referee
     FROM referral_rewards r JOIN users a ON a.id = r.ambassador_id JOIN users u ON u.id = r.referee_id
     WHERE r.referee_id = ?`,
  )
    .bind(refereeId)
    .first<{ code: string; expires_at: number; name: string; email: string; referee: string }>();
  if (!row) return;
  await sendTemplateEmail("referral.reward", row.email, {
    name: row.name,
    referee: row.referee,
    code: row.code,
    expires: formatDate(row.expires_at),
    url: `${env.BETTER_AUTH_URL}/konto/polec`,
  });
}

async function getUser(userId: string) {
  return env.DB.prepare("SELECT name, email FROM users WHERE id = ?")
    .bind(userId)
    .first<{ name: string; email: string }>();
}

async function productName(product: string) {
  return pick((await getProduct(product))?.name) ?? product;
}

async function sendConfirmation(userId: string, product: string, amount: number) {
  const user = await getUser(userId);
  if (!user) return;
  await sendTemplateEmail("purchase.confirmation", user.email, {
    name: user.name,
    product: await productName(product),
    amount: formatPLN(amount),
    url: `${env.BETTER_AUTH_URL}/konto`,
  });
}

/**
 * Każdy zakup: informacja dla admina („Nowy zakup: …”). Sygnał do działania („Nowe lekcje do umówienia”)
 * przychodzi osobno, gdy kursant poprosi o termin.
 */
async function notifyNewPurchase(userId: string, product: string, amount: number, lessons: number) {
  const user = await getUser(userId);
  if (!user) return;
  await sendTemplateEmail(
    "admin.newPurchase",
    env.CONTACT_EMAIL,
    {
      name: user.name,
      email: user.email,
      product: await productName(product),
      amount: formatPLN(amount),
      lessons,
      left: await lessonsLeft(userId),
      url: `${env.BETTER_AUTH_URL}/admin/uzytkownicy/${userId}`,
    },
    undefined,
    user.email,
  );
}

export async function lessonsLeft(userId: string) {
  const row = await env.DB.prepare("SELECT lessons_total - lessons_used AS n FROM lesson_balance WHERE user_id = ?")
    .bind(userId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

async function notifyAdmin(userId: string, product: string, s: CheckoutSession) {
  const user = await getUser(userId);
  await sendTemplateEmail("admin.needsReview", env.ADMIN_EMAIL, {
    name: user?.name ?? userId,
    email: user?.email ?? "",
    product: await productName(product),
    amount: formatPLN(s.amount_total ?? 0),
    session: s.id,
    url: `${env.BETTER_AUTH_URL}/admin/uzytkownicy/${userId}`,
  });
}

// --- Zwroty --------------------------------------------------------------------------

/**
 * Pełny zwrot (charge.refunded): cofa dostęp z tego zakupu (w tym podcasty wybrane z pakietu
 * lub Kontynuacji), usuwa niewykorzystane wybory i odejmuje nadane lekcje.
 * Status „refunded” zwalnia zakup bazowy, więc po zwrocie Kontynuacji można ją kupić ponownie.
 */
export async function refundCharge(eventId: string, type: string, charge: Charge): Promise<HandleResult> {
  if (await seen(eventId)) return "duplicate";
  if (!charge.refunded || !charge.payment_intent) return recordOnly(eventId, type); // zwrot częściowy: bez zmian

  const purchase = await env.DB.prepare(
    `SELECT id, user_id, lessons_granted, product_type, created_at FROM purchases
     WHERE stripe_payment_intent = ? AND status IN ('paid', 'needs_review')`,
  )
    .bind(charge.payment_intent)
    .first<{ id: number; user_id: string; lessons_granted: number; product_type: string; created_at: number }>();
  if (!purchase) return recordOnly(eventId, type);

  const stmts = [
    recordEvent(eventId, type),
    env.DB.prepare("UPDATE purchases SET status = 'refunded', refunded_at = unixepoch() WHERE id = ?").bind(purchase.id),
    env.DB.prepare("DELETE FROM entitlements WHERE purchase_id = ? AND source = 'purchase'").bind(purchase.id),
    env.DB.prepare("DELETE FROM podcast_picks WHERE purchase_id = ?").bind(purchase.id),
    // Zwrot oferty indywidualnej: zapytanie wraca do „zamkniętych”; admin może je otworzyć i wysłać nową ofertę.
    env.DB.prepare(
      "UPDATE leads SET status = 'closed' WHERE id = (SELECT lead_id FROM offers WHERE purchase_id = ?)",
    ).bind(purchase.id),
    env.DB.prepare("UPDATE offers SET status = 'refunded' WHERE purchase_id = ?").bind(purchase.id),
    // Zwrot w 30 dni od zakupu unieważnia niewykorzystany kod nagrody, który ten zakup dał
    // (przy progu za podcasty: także zwrot wcześniejszego podcastu, który się do progu liczył).
    env.DB.prepare(
      `UPDATE referral_rewards SET revoked_at = unixepoch()
       WHERE referee_id = ? AND redeemed_at IS NULL AND revoked_at IS NULL
         AND ? > unixepoch() - ?
         AND (purchase_id = ?
              OR (? = 'podcast' AND ? <= created_at
                  AND (SELECT product_type FROM purchases WHERE id = referral_rewards.purchase_id) = 'podcast'))`,
    ).bind(
      purchase.user_id,
      purchase.created_at,
      REFERRAL_REFUND_DAYS * 86400,
      purchase.id,
      purchase.product_type,
      purchase.created_at,
    ),
  ];
  if (purchase.lessons_granted > 0) {
    // Lekcji już odbytych nie da się „oddać”: saldo nie spada poniżej wykorzystanych.
    // Wpis w historii przed zmianą salda, z faktycznie odjętą liczbą.
    stmts.push(
      env.DB.prepare(
        `INSERT INTO lesson_ledger (user_id, kind, delta_total, purchase_id)
         SELECT user_id, 'refund', MAX(lessons_used, lessons_total - ?) - lessons_total, ? FROM lesson_balance
         WHERE user_id = ? AND MAX(lessons_used, lessons_total - ?) != lessons_total`,
      ).bind(purchase.lessons_granted, purchase.id, purchase.user_id, purchase.lessons_granted),
    );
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

// --- Wybór podcastu z pakietu / Kontynuacji -----------------------------------------

export async function picksLeft(userId: string) {
  const row = await env.DB.prepare(
    `SELECT COALESCE(SUM(k.picks_total - k.picks_used), 0) AS n FROM podcast_picks k
     JOIN purchases p ON p.id = k.purchase_id
     WHERE k.user_id = ? AND p.status = 'paid'`,
  )
    .bind(userId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

export type PickResult = "done" | "none" | "owned" | "invalid";

/**
 * Zużywa jeden wybór (z najstarszego opłaconego zakupu z wolnymi wyborami) i nadaje dostęp.
 * Jeden batch: wpis do entitlements powstaje tylko, jeśli udało się zużyć wybór,
 * więc podwójne kliknięcie nie zużyje dwóch wyborów ani nie nada dostępu za darmo.
 */
export async function pickPodcast(userId: string, podcastId: string): Promise<PickResult> {
  const podcast = await getPodcast(podcastId, { fresh: true });
  if (!podcast || podcast.isDemo || podcast.isPrivate) return "invalid";
  const owned = await env.DB.prepare("SELECT 1 FROM entitlements WHERE user_id = ? AND podcast_id = ?")
    .bind(userId, podcastId)
    .first();
  if (owned) return "owned";

  const source = await env.DB.prepare(
    `SELECT k.purchase_id FROM podcast_picks k JOIN purchases p ON p.id = k.purchase_id
     WHERE k.user_id = ? AND p.status = 'paid' AND k.picks_used < k.picks_total
     ORDER BY p.created_at ASC LIMIT 1`,
  )
    .bind(userId)
    .first<{ purchase_id: number }>();
  if (!source) return "none";

  const [update] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE podcast_picks SET picks_used = picks_used + 1
       WHERE purchase_id = ? AND picks_used < picks_total
         AND NOT EXISTS (SELECT 1 FROM entitlements WHERE user_id = ? AND podcast_id = ?)`,
    ).bind(source.purchase_id, userId, podcastId),
    // changes() = wynik poprzedniego UPDATE w tej samej transakcji.
    env.DB.prepare(
      `INSERT INTO entitlements (user_id, podcast_id, source, purchase_id)
       SELECT ?, ?, 'purchase', ? WHERE changes() = 1`,
    ).bind(userId, podcastId, source.purchase_id),
  ]);
  return update.meta.changes === 1 ? "done" : "none";
}
