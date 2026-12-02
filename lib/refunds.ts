import { env, waitUntil } from "cloudflare:workers";
import { sendTemplateEmail } from "@/lib/email";
import { formatDate, formatDateTime } from "@/lib/format";
import { OPEN_LESSON_SQL } from "@/lib/lessonStatus";
import { priceId } from "@/lib/products";
import {
  findPurchase,
  getUser,
  lessonRemoval,
  productName,
  revokePurchase,
  type HandleResult,
  type PurchaseRow,
} from "@/lib/purchases";
import { formatPLN, getPrice, stripe } from "@/lib/stripe";
import { allocateGrants } from "@/lib/validity";
import { syncCalendars } from "@/lib/calendarSync";

/**
 * Zwroty (regulamin, decyzje właściciela 30.11.2026):
 * - „Odstąpienie (14 dni)” (art. 35 u.p.k.): tylko w 14 dni od zakupu i tylko za nieodbyte lekcje
 *   (umówiona, ale nieodbyta = niewykonana; przepadła liczy się jak odbyta). Kwota proporcjonalna
 *   do ceny z umowy: zapłacone × (nieodbyte × wartość lekcji) ÷ wartość katalogowa zakupu,
 *   wartość lekcji = cena „Podcast + lekcja” − cena podcastu. Podcasty są dostarczone, nie wracają.
 * - „Zwrot z mojej winy”: kwotę wpisuje admin (podpowiedź = kwota proporcjonalna), lekcje zabiera albo zostawia.
 * - „Pełny zwrot” (np. brak akceptacji rezerwacji w 24 h): cała zapłacona reszta, cofa cały zakup.
 * Zawsze najpierw Stripe (Idempotency-Key), potem D1. Refund ma metadane (purchase_id, kind, lessons),
 * więc gdyby zapis w D1 się nie udał, dokończy go webhook charge.refunded (purchase_refunds: raz na refund).
 */

export const WITHDRAWAL_DAYS = 14;

export type RefundKind = "withdrawal" | "fault" | "full";

type Purchase = PurchaseRow & {
  amount_pln: number;
  refunded_amount: number;
  status: string;
  dispute_status: string | null;
  stripe_payment_intent: string | null;
};

const loadPurchase = (purchaseId: number) =>
  env.DB.prepare(
    `SELECT id, user_id, lessons_granted, product_type, created_at, amount_pln, refunded_amount, status,
            dispute_status, stripe_payment_intent
     FROM purchases WHERE id = ?`,
  )
    .bind(purchaseId)
    .first<Purchase>();

/** Koszyk: wartość katalogowa (przed rabatem) zapisana w szkicu zakupu. */
async function cartCatalog(purchaseId: number) {
  const row = await env.DB.prepare(
    `SELECT d.catalog_amount AS v FROM checkout_drafts d
     WHERE d.stripe_session_id = (SELECT stripe_session_id FROM purchases WHERE id = ?)`,
  )
    .bind(purchaseId)
    .first<{ v: number | null }>();
  return row?.v ?? null;
}

/** Wartość katalogowa zakupu (suma cen katalogowych jego elementów) w groszach; null = brak cennika (oferta). */
async function catalogValue(p: Purchase, podcast: number, withLesson: number) {
  switch (p.product_type) {
    case "podcast":
      return podcast;
    case "podcast_lesson":
      return withLesson;
    case "lesson_addon":
      // Sama lekcja (podcast był już na koncie): wartość katalogowa = wartość lekcji.
      return withLesson - podcast;
    case "lesson_package":
      return 4 * withLesson;
    case "lesson_package8":
      return 8 * withLesson;
    case "podcast_cart":
      return await cartCatalog(p.id);
    default:
      return null;
  }
}

export type RefundQuote = {
  purchaseId: number;
  paid: number;
  refunded: number;
  /** Ile jeszcze można zwrócić (zapłacone − zwrócone). */
  left: number;
  /** Nieodbyte lekcje z tego zakupu (wolne + umówione/czekające). */
  undone: number;
  lessonValue: number;
  catalogValue: number | null;
  /** Kwota proporcjonalna (odstąpienie; podpowiedź przy zwrocie z winy), null przy ofercie. */
  proportional: number | null;
  withdrawalUntil: number;
  canWithdraw: boolean;
};

/** Wycena zwrotu dla opłaconego zakupu bez sporu, z płatnością w Stripe. */
export async function quoteRefund(userId: string, purchaseId: number): Promise<RefundQuote | null> {
  const p = await loadPurchase(purchaseId);
  if (!p || p.user_id !== userId || p.status !== "paid" || p.dispute_status || !p.stripe_payment_intent) return null;
  const left = p.amount_pln - p.refunded_amount;
  if (left <= 0) return null;
  const [podcast, withLesson, grants, hasGrant, taken] = await Promise.all([
    getPrice(priceId("podcast")),
    getPrice(priceId("podcast_lesson")),
    allocateGrants(env.DB, userId),
    env.DB.prepare("SELECT 1 FROM lesson_grants WHERE purchase_id = ? LIMIT 1").bind(p.id).first(),
    env.DB.prepare("SELECT COALESCE(SUM(lessons), 0) AS n FROM purchase_refunds WHERE purchase_id = ?").bind(p.id).first<{ n: number }>(),
  ]);
  const lessonValue = withLesson.amount - podcast.amount;
  const own = grants.filter((g) => g.purchase_id === p.id);
  // Zakup sprzed transz (przed migracją 0012) nie ma własnej transzy: liczymy jego lekcje jako nieodbyte,
  // bez tych, które zabrał już wcześniejszy zwrot.
  const undone = hasGrant
    ? own.reduce((s, g) => s + g.qty - g.expired - g.used, 0)
    : Math.max(0, p.lessons_granted - (taken?.n ?? 0));
  const catalog = await catalogValue(p, podcast.amount, withLesson.amount);
  const proportional = catalog ? Math.min(left, Math.round((p.amount_pln * undone * lessonValue) / catalog)) : null;
  const withdrawalUntil = p.created_at + WITHDRAWAL_DAYS * 86400;
  return {
    purchaseId: p.id,
    paid: p.amount_pln,
    refunded: p.refunded_amount,
    left,
    undone,
    lessonValue,
    catalogValue: catalog,
    proportional,
    withdrawalUntil,
    canWithdraw: withdrawalUntil > Date.now() / 1000 && undone > 0 && (proportional ?? 0) > 0,
  };
}

export type RefundResult = "done" | "none" | "invalid" | "stripe";

/** Wybór kursanta przy odstąpieniu: konkretne rezerwacje zakupu i liczba lekcji bez terminu. */
export type LessonPick = { bookingIds: number[]; free: number };

/** Kwota odstąpienia od `lessons` lekcji: zapłacone × (lekcje × wartość lekcji) ÷ wartość katalogowa (≤ do zwrotu). */
export function withdrawalAmount(q: RefundQuote, lessons: number) {
  if (!q.catalogValue) return 0;
  return Math.min(q.left, Math.round((q.paid * lessons * q.lessonValue) / q.catalogValue));
}

/**
 * Zwrot z panelu admina. Limit kwoty i warunki sprawdzane tutaj (po stronie serwera).
 * withdrawal: kwota z wyliczenia, zabiera nieodbyte lekcje; fault: kwota od admina (1 … zapłacone − zwrócone).
 */
export async function refundPurchase(
  userId: string,
  purchaseId: number,
  opts:
    | { kind: "withdrawal"; by?: "admin" | "student"; pick?: LessonPick }
    | { kind: "fault"; amount: number; takeLessons: boolean },
): Promise<RefundResult> {
  const by = opts.kind === "withdrawal" ? (opts.by ?? "admin") : "admin";
  const q = await quoteRefund(userId, purchaseId);
  if (!q) return "none";
  let amount: number;
  let lessons: number;
  let bookingIds: number[] | undefined;
  if (opts.kind === "withdrawal") {
    if (!q.canWithdraw || !q.proportional) return "none";
    if (opts.pick) {
      // Odstąpienie od wybranych lekcji: tylko otwarte rezerwacje tego zakupu i lekcje bez terminu z tego zakupu.
      const open = await openBookingsOf(purchaseId);
      const ids = [...new Set(opts.pick.bookingIds)];
      const unbooked = Math.max(0, q.undone - open.length);
      if (!ids.every((id) => open.some((b) => b.id === id))) return "invalid";
      if (!Number.isInteger(opts.pick.free) || opts.pick.free < 0 || opts.pick.free > unbooked) return "invalid";
      lessons = ids.length + opts.pick.free;
      if (lessons < 1 || lessons > q.undone) return "invalid";
      amount = withdrawalAmount(q, lessons);
      bookingIds = ids.sort((a, b) => a - b);
    } else {
      amount = q.proportional;
      lessons = q.undone;
    }
  } else {
    if (!Number.isInteger(opts.amount) || opts.amount < 1 || opts.amount > q.left) return "invalid";
    amount = opts.amount;
    lessons = opts.takeLessons ? q.undone : 0;
  }
  const p = (await loadPurchase(purchaseId))!;
  let refundId: string;
  try {
    const refund = await stripe<{ id: string }>(
      "POST",
      "/refunds",
      {
        payment_intent: p.stripe_payment_intent,
        amount,
        reason: "requested_by_customer",
        metadata: {
          purchase_id: String(purchaseId),
          kind: opts.kind,
          lessons: String(lessons),
          by,
          ...(bookingIds ? { bookings: bookingIds.join(",") } : {}),
        },
      },
      // Ten sam stan zakupu + ta sama decyzja = ten sam klucz (podwójne kliknięcie nie zwróci dwa razy).
      `refund-${purchaseId}-${opts.kind}-${q.refunded}-${amount}-${lessons}-${bookingIds?.join(".") ?? "all"}`,
    );
    refundId = refund.id;
  } catch (e) {
    console.error("[stripe] refund", purchaseId, e);
    return "stripe";
  }
  await applyRefund(refundId, p, opts.kind, amount, lessons, bookingIds).catch((e) =>
    // Pieniądze wróciły; D1 dokończy webhook charge.refunded (metadane refundu).
    console.error("[refund] zapis w D1 nieudany, dokończy webhook", purchaseId, refundId, e),
  );
  const at = Math.floor(Date.now() / 1000);
  waitUntil(sendRefundEmail(p, opts.kind, amount, lessons, q, at).catch((e) => console.error("[refund] e-mail", e)));
  if (by === "student") {
    waitUntil(sendAdminWithdrawalEmail(p, amount, lessons, at).catch((e) => console.error("[refund] e-mail admin", e)));
  }
  if (lessons > 0) waitUntil(syncCalendars().catch((e) => console.error("[calendar-sync]", e)));
  return "done";
}

/**
 * Zapis zwrotu częściowego w D1: wpis purchase_refunds (klucz = refund_id, więc tylko raz), kwota przy zakupie,
 * zabranie `lessons` nieodbytych lekcji (umówione ponad saldo zostają anulowane). Zwraca false, gdy już zapisany.
 */
async function applyRefund(
  refundId: string,
  p: PurchaseRow,
  kind: RefundKind | "manual",
  amount: number,
  lessons: number,
  bookingIds?: number[],
) {
  const done = await env.DB.prepare("SELECT 1 FROM purchase_refunds WHERE refund_id = ?").bind(refundId).first();
  if (done) return false;
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(
      "INSERT INTO purchase_refunds (refund_id, purchase_id, kind, amount, lessons) VALUES (?, ?, ?, ?, ?)",
    ).bind(refundId, p.id, kind, amount, lessons),
    env.DB.prepare("UPDATE purchases SET refunded_amount = refunded_amount + ? WHERE id = ?").bind(amount, p.id),
  ];
  if (lessons > 0) stmts.push(...lessonRemoval(p, lessons, await allocateGrants(env.DB, p.user_id), bookingIds));
  try {
    await env.DB.batch(stmts);
  } catch (e) {
    if (String(e).includes("UNIQUE")) return false;
    throw e;
  }
  return true;
}

/**
 * Pełny zwrot z winy lektora (np. rezerwacja odrzucona albo bez akceptacji w 24 h): cała zapłacona reszta
 * i cofnięcie zakupu (dostęp do podcastów, lekcje, rezerwacje). Zakup za 0 zł (kod za polecenie): samo cofnięcie;
 * kod się nie odnawia.
 */
export async function fullRefund(purchaseId: number): Promise<RefundResult> {
  const p = await loadPurchase(purchaseId);
  if (!p || p.status !== "paid") return "none";
  const left = p.amount_pln - p.refunded_amount;
  let refundId: string | null = null;
  if (left > 0 && p.stripe_payment_intent) {
    try {
      const refund = await stripe<{ id: string }>(
        "POST",
        "/refunds",
        {
          payment_intent: p.stripe_payment_intent,
          amount: left,
          reason: "requested_by_customer",
          metadata: { purchase_id: String(purchaseId), kind: "full", lessons: "0" },
        },
        `refund-${purchaseId}-full`,
      );
      refundId = refund.id;
    } catch (e) {
      console.error("[stripe] full refund", purchaseId, e);
      return "stripe";
    }
  }
  await revokeFull(p, refundId, left).catch((e) =>
    console.error("[refund] cofnięcie w D1 nieudane, dokończy webhook", purchaseId, e),
  );
  waitUntil(syncCalendars().catch((e) => console.error("[calendar-sync]", e)));
  return "done";
}

/**
 * Cofnięcie całego zakupu po pełnym zwrocie. insertRefund = false: wpis purchase_refunds już jest
 * (ręczny refund w Stripe zapisany przez applyRefund); refundId służy wtedy tylko do dopisania lekcji.
 */
async function revokeFull(
  p: Purchase | PurchaseRow,
  refundId: string | null,
  amount: number,
  extra: D1PreparedStatement[] = [],
  insertRefund = true,
) {
  const stmts = [...extra];
  if (refundId && insertRefund) {
    stmts.push(
      env.DB.prepare(
        "INSERT OR IGNORE INTO purchase_refunds (refund_id, purchase_id, kind, amount) VALUES (?, ?, 'full', ?)",
      ).bind(refundId, p.id, amount),
    );
  }
  const status = await env.DB.prepare("SELECT status FROM purchases WHERE id = ?").bind(p.id).first<{ status: string }>();
  if (status?.status === "refunded") {
    if (stmts.length) await env.DB.batch(stmts);
    return;
  }
  await revokePurchase(p, stmts, refundId);
}

// --- Webhook charge.refunded -----------------------------------------------------------

type Charge = { id: string; payment_intent: string | null; refunded: boolean; amount: number; amount_refunded: number };
type Refund = { id: string; amount: number; status: string; metadata: Record<string, string> };

const recordEvent = (id: string, type: string) =>
  env.DB.prepare("INSERT INTO stripe_events (event_id, type) VALUES (?, ?)").bind(id, type);

/**
 * charge.refunded: każdy refund tej płatności zapisujemy raz (purchase_refunds).
 * Refund z panelu (metadane kind) dokańczamy, jeśli panel nie zdążył zapisać D1: withdrawal/fault → zwrot
 * częściowy, full → cofnięcie zakupu. Refund zrobiony ręcznie w Stripe (bez metadanych) → „manual”;
 * gdy płatność jest w całości zwrócona, a był ręczny refund, cofamy cały zakup (jak wcześniej).
 */
export async function refundCharge(eventId: string, type: string, charge: Charge): Promise<HandleResult> {
  if (await env.DB.prepare("SELECT 1 FROM stripe_events WHERE event_id = ?").bind(eventId).first()) return "duplicate";
  const purchase = charge.payment_intent ? await findPurchase(charge.payment_intent) : null;
  if (!purchase) {
    await env.DB.prepare("INSERT OR IGNORE INTO stripe_events (event_id, type) VALUES (?, ?)").bind(eventId, type).run();
    return "ignored";
  }
  const { data: refunds } = await stripe<{ data: Refund[] }>("GET", "/refunds", { charge: charge.id, limit: 100 });
  let manual: string | null = null;
  for (const r of refunds) {
    if (r.status === "failed" || r.status === "canceled") continue;
    const kind = r.metadata?.kind;
    if (kind === "full") await revokeFull(purchase, r.id, r.amount);
    else if (kind === "withdrawal" || kind === "fault") {
      const ids = r.metadata.bookings ? r.metadata.bookings.split(",").map(Number).filter(Number.isInteger) : undefined;
      await applyRefund(r.id, purchase, kind, r.amount, Number(r.metadata.lessons) || 0, ids);
    } else {
      manual ??= r.id; // Stripe zwraca najnowsze najpierw: lekcje przypisujemy refundowi, który domknął płatność.
      await applyRefund(r.id, purchase, "manual", r.amount, 0);
    }
  }
  if (manual && charge.refunded) await revokeFull(purchase, manual, 0, [recordEvent(eventId, type)], false);
  else await env.DB.prepare("INSERT OR IGNORE INTO stripe_events (event_id, type) VALUES (?, ?)").bind(eventId, type).run();
  return "processed";
}

// --- E-mail do kursanta ------------------------------------------------------------------

async function sendRefundEmail(
  p: Purchase,
  kind: "withdrawal" | "fault",
  amount: number,
  lessons: number,
  q: RefundQuote,
  at: number,
) {
  const user = await getUser(p.user_id);
  if (!user) return;
  await sendTemplateEmail(`refund.${kind}`, user.email, {
    name: user.name,
    product: await productName(p.product_type),
    date: formatDate(p.created_at),
    paid: formatPLN(p.amount_pln),
    lessons,
    lessonValue: formatPLN(q.lessonValue),
    catalogValue: q.catalogValue ? formatPLN(q.catalogValue) : "",
    amount: formatPLN(amount),
    withdrawnAt: formatDateTime(at),
  });
}

/** Kursant sam odstąpił od umowy: informacja do kontakt@ (nic do zrobienia, zwrot już wykonany). */
async function sendAdminWithdrawalEmail(p: Purchase, amount: number, lessons: number, at: number) {
  const user = await getUser(p.user_id);
  if (!user) return;
  await sendTemplateEmail(
    "admin.withdrawal",
    env.CONTACT_EMAIL,
    {
      name: user.name,
      email: user.email,
      product: await productName(p.product_type),
      date: formatDate(p.created_at),
      lessons,
      amount: formatPLN(amount),
      withdrawnAt: formatDateTime(at),
      url: `${env.BETTER_AUTH_URL}/admin/uzytkownicy/${encodeURIComponent(p.user_id)}`,
    },
    undefined,
    user.email,
  );
}

// --- Odstąpienie przez kursanta ------------------------------------------------------------

export type Withdrawable = {
  quote: RefundQuote;
  productType: string;
  createdAt: number;
  /** Podcasty, przy których pokazujemy „Odstąp od umowy” (nadane tym zakupem, podcast dokupionej lekcji, podcasty rezerwacji). */
  podcastIds: string[];
  /** Podcasty nadane tym zakupem (zostają po odstąpieniu). */
  granted: string[];
};

/** Zakupy kursanta, od których może dziś odstąpić (14 dni, nieodbyte lekcje, kwota > 0; bez ofert indywidualnych). */
export async function listWithdrawable(userId: string): Promise<Withdrawable[]> {
  const since = Math.floor(Date.now() / 1000) - WITHDRAWAL_DAYS * 86400;
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.product_type, p.created_at, p.podcast_id,
            (SELECT group_concat(e.podcast_id, char(9)) FROM entitlements e WHERE e.purchase_id = p.id) AS ents,
            (SELECT group_concat(r.podcast_id, char(9)) FROM lesson_requests r
             WHERE r.purchase_id = p.id AND r.podcast_id IS NOT NULL AND r.${OPEN_LESSON_SQL}) AS booked
     FROM purchases p
     WHERE p.user_id = ? AND p.status = 'paid' AND p.dispute_status IS NULL AND p.lessons_granted > 0
       AND p.created_at > ? AND p.product_type != 'custom_offer'
     ORDER BY p.created_at`,
  )
    .bind(userId, since)
    .all<{ id: number; product_type: string; created_at: number; podcast_id: string | null; ents: string | null; booked: string | null }>();
  const out: Withdrawable[] = [];
  for (const r of results) {
    const quote = await quoteRefund(userId, r.id);
    if (!quote?.canWithdraw) continue;
    // Podcasty zakupu i podcasty jego otwartych rezerwacji (stary pakiet bez przypisanych podcastów).
    const ids = new Set([...(r.ents ? r.ents.split("\t") : []), ...(r.booked ? r.booked.split("\t") : [])]);
    if (r.podcast_id) ids.add(r.podcast_id);
    const granted = r.ents ? r.ents.split("\t") : [];
    out.push({ quote, productType: r.product_type, createdAt: r.created_at, podcastIds: [...ids], granted });
  }
  return out;
}

/**
 * Linki „Odstąp od umowy” per podcast (na kartach „Twoje podcasty”). Gdy przy jednym podcaście są dwa zakupy
 * (np. „Podcast + lekcja” i dokupiona lekcja), etykieta mówi, którego zakupu dotyczy.
 */
export async function withdrawLinks(userId: string, t: (key: string, vars?: Record<string, string | number>) => string) {
  const list = await listWithdrawable(userId);
  const byPodcast = new Map<string, Withdrawable[]>();
  // Klucz "" = zakup bez podcastu (stare pakiety z wyborem po zakupie): link w sekcji „Lekcje”.
  for (const w of list) {
    for (const id of w.podcastIds.length ? w.podcastIds : [""]) byPodcast.set(id, [...(byPodcast.get(id) ?? []), w]);
  }
  const names = new Map(await Promise.all([...new Set(list.map((w) => w.productType))].map(async (k) => [k, await productName(k)] as const)));
  const out = new Map<string, { href: string; label: string }[]>();
  for (const [id, ws] of byPodcast) {
    out.set(
      id,
      ws.map((w) => ({
        href: `/konto/odstapienie/${w.quote.purchaseId}${id ? `?podcast=${encodeURIComponent(id)}` : ""}`,
        label:
          ws.length > 1 || id === ""
            ? t("account.withdraw.linkFor", { product: names.get(w.productType) ?? w.productType, date: formatDate(w.createdAt) })
            : t("account.withdraw.link"),
      })),
    );
  }
  return out;
}

/** Otwarte rezerwacje zakupu (do wyboru przy odstąpieniu): termin w czasie Warszawy (stara prośba: brak) i podcast. */
export async function openBookingsOf(purchaseId: number) {
  const { results } = await env.DB.prepare(
    `SELECT id, meeting1_at, podcast_id, status FROM lesson_requests
     WHERE purchase_id = ? AND ${OPEN_LESSON_SQL} ORDER BY meeting1_at IS NULL, meeting1_at, id`,
  )
    .bind(purchaseId)
    .all<{ id: number; meeting1_at: string | null; podcast_id: string | null; status: string }>();
  return results;
}
