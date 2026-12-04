import { env, waitUntil } from "cloudflare:workers";
import { OPEN_LESSON_SQL } from "@/lib/lessonStatus";
import { allocateGrants } from "@/lib/validity";
import { getBooking, notifyStudent, syncSoon, type BookingRow } from "@/lib/bookings";
import { openClaim } from "@/lib/claims";
import { recordEvent } from "@/lib/lessonEvents";
import { sendTemplateEmail } from "@/lib/email";
import { formatDate } from "@/lib/format";
import { formatMeeting } from "@/lib/lessons";
import { priceId } from "@/lib/products";
import { getUser } from "@/lib/purchases";
import { CREDIT_VALID_MONTHS } from "@/lib/referrals";
import { applyRefund, catalogValue, loadPurchase } from "@/lib/refunds";
import { formatPLN, getOrCreateCustomer, getPrice, stripe } from "@/lib/stripe";

/**
 * Zwrot za lekcję odwołaną przez lektora (decyzje właściciela 3.12.2026, pyt. 5 i 6):
 * - kwota = wartość jednej lekcji z ceny umowy: zapłacone × wartość lekcji ÷ wartość katalogowa zakupu
 *   (wzór odstąpienia z Etapu 7; „Lekcja do podcastu”: cała zapłacona kwota). Podcasty zostają;
 * - część opłacona kodem (za polecenie albo za wcześniejszy zwrot) wraca jako nowy kod Stripe na tę część,
 *   ważny 3 miesiące, przypisany do klienta;
 * - oferta indywidualna, zakup do weryfikacji albo ze sporem: zgłoszenie „refund” do lektora (kwotę ustala on);
 * - lekcja bez zakupu (prezent): zwrotu nie ma, tylko nowy termin (UI nie pokazuje wyboru zwrotu);
 * - błąd Stripe: licznik prób (refund_attempts), cron ponawia; po REFUND_MAX_ATTEMPTS e-mail do admin@ i koniec pętli.
 */

export type TutorRefundResult = "done" | "claim" | "none" | "stripe";

/**
 * Zakup, z którego opłacono odwołaną lekcję. Rezerwacja z zakupu ma go w `purchase_id`. Lekcja z puli (umówiona z salda,
 * np. zwolniona wcześniejszym anulowaniem) nie ma, więc ustalamy go tak jak przydział transz w `allocateGrants`:
 * zużyte, potem otwarte lekcje (wg numeru rezerwacji) zajmują transze od najwcześniej wygasającej. Transza bez zakupu
 * (prezent) = nic nie zapłacono, zwrotu nie ma (tylko nowy termin).
 */
export async function fundingPurchase(b: Pick<BookingRow, "id" | "user_id" | "status" | "purchase_id">): Promise<number | null> {
  if (b.status !== "tutor_cancelled") return null;
  if (b.purchase_id != null) return b.purchase_id;
  const [grants, open] = await Promise.all([
    allocateGrants(env.DB, b.user_id),
    env.DB.prepare(`SELECT id FROM lesson_requests WHERE user_id = ? AND ${OPEN_LESSON_SQL} ORDER BY id`).bind(b.user_id).all<{ id: number }>(),
  ]);
  let k = open.results.findIndex((r) => r.id === b.id);
  if (k < 0) return null;
  for (const g of grants) {
    const cap = g.qty - g.expired - g.used;
    if (cap <= 0) continue;
    if (k < cap) return g.purchase_id ?? null;
    k -= cap;
  }
  return null;
}

/** Czy dla tej lekcji kursant może wybrać zwrot (lekcja z zakupu, także umówiona z puli). */
export const refundable = async (b: Pick<BookingRow, "id" | "user_id" | "status" | "purchase_id">) => (await fundingPurchase(b)) != null;

const maxAttempts = () => Number(env.REFUND_MAX_ATTEMPTS) || 3;

type Amounts = { cash: number; credit: number };

/** Kwota zwrotu i kodu za jedną lekcję zakupu; null = brak cennika (oferta) albo zakup niezdatny do zwrotu automatycznego. */
async function amountsFor(purchaseId: number): Promise<(Amounts & { pi: string | null; left: number }) | null> {
  const p = await loadPurchase(purchaseId);
  if (!p || p.status !== "paid" || p.dispute_status) return null;
  const [podcast, withLesson] = await Promise.all([getPrice(priceId("podcast")), getPrice(priceId("podcast_lesson"))]);
  const catalog = await catalogValue(p, podcast.amount, withLesson.amount);
  if (!catalog) return null;
  const lessonValue = withLesson.amount - podcast.amount;
  const left = p.amount_pln - p.refunded_amount;
  const cash = Math.min(left, Math.round((p.amount_pln * lessonValue) / catalog));
  const credit = Math.round(((p.discount_amount ?? 0) * lessonValue) / catalog);
  if (cash > 0 && !p.stripe_payment_intent) return null;
  return { cash, credit, pi: p.stripe_payment_intent, left };
}

/** Kursant wybrał zwrot za lekcję odwołaną przez lektora (albo cron ponawia nieudaną próbę). */
export async function refundTutorCancelled(userId: string, bookingId: number): Promise<TutorRefundResult> {
  const b = await getBooking(bookingId);
  if (!b || b.user_id !== userId) return "none";
  const purchaseId = await fundingPurchase(b);
  if (purchaseId == null) return "none";
  const a = await amountsFor(purchaseId);
  if (!a) {
    // Oferta indywidualna / zakup do weryfikacji / spór: decyzję i kwotę podejmuje lektor.
    await openClaim({ userId, kind: "refund", bookingId, purchaseId, message: null });
    return "claim";
  }

  let refundId = `lesson-${bookingId}`; // zakup w całości opłacony kodem: zwrot tylko kodem
  if (a.cash > 0) {
    try {
      const refund = await stripe<{ id: string }>(
        "POST",
        "/refunds",
        {
          payment_intent: a.pi,
          amount: a.cash,
          reason: "requested_by_customer",
          metadata: { purchase_id: String(purchaseId), kind: "fault", lessons: "1", by: "tutor_cancel", bookings: String(bookingId) },
        },
        `refund-tutor-${bookingId}`,
      );
      refundId = refund.id;
    } catch (e) {
      console.error("[refund] zwrot po odwołaniu nieudany", { bookingId, purchaseId, attempt: b.refund_attempts + 1 }, e);
      await failedAttempt(b, String(e));
      return "stripe";
    }
  }
  // Lekcja z puli: po udanym zwrocie wiążemy ją z zakupem, z którego została opłacona (dalej jak lekcja z zakupu).
  if (b.purchase_id == null) {
    await env.DB.prepare("UPDATE lesson_requests SET purchase_id = ?, updated_at = unixepoch() WHERE id = ? AND purchase_id IS NULL")
      .bind(purchaseId, bookingId)
      .run();
  }
  const p = (await loadPurchase(purchaseId))!;
  await applyRefund(refundId, p, "fault", a.cash, 1, [bookingId]).catch((e) =>
    console.error("[refund] zapis w D1 nieudany, dokończy webhook", purchaseId, refundId, e),
  );
  await env.DB.prepare("UPDATE lesson_requests SET cancel_reason = 'refund', updated_at = unixepoch() WHERE id = ?").bind(bookingId).run();
  await recordEvent({ bookingId, userId, kind: "refund", actor: "student", actorUserId: userId, note: `purchase:${purchaseId}` });
  syncSoon();

  let code: { code: string; expires: number } | null = null;
  if (a.credit > 0) {
    code = await issueRefundCredit(userId, purchaseId, bookingId, a.credit).catch((e) => {
      console.error("[refund] kod za zwrot nie wydany", bookingId, e);
      return null;
    });
  }
  waitUntil(
    notifyStudent("refund.lesson", b, {
      date: formatMeeting(b.meeting1_at),
      amount: formatPLN(a.cash),
      creditInfo: code ? `${code.code} (${formatPLN(a.credit)}, ${formatDate(code.expires)})` : "—",
    }).catch((e) => console.error("[refund] e-mail", e)),
  );
  return "done";
}

/** Nieudana próba: licznik; po REFUND_MAX_ATTEMPTS e-mail do admin@ (raz), cron przestaje ponawiać. */
async function failedAttempt(b: BookingRow, error: string) {
  const row = await env.DB.prepare(
    "UPDATE lesson_requests SET refund_attempts = refund_attempts + 1, updated_at = unixepoch() WHERE id = ? RETURNING refund_attempts",
  )
    .bind(b.id)
    .first<{ refund_attempts: number }>();
  if ((row?.refund_attempts ?? 0) < maxAttempts()) return;
  const marked = await env.DB.prepare(
    "UPDATE lesson_requests SET refund_alerted_at = unixepoch() WHERE id = ? AND refund_alerted_at IS NULL",
  )
    .bind(b.id)
    .run();
  if (marked.meta.changes !== 1) return;
  const user = await getUser(b.user_id);
  await sendTemplateEmail("admin.refundFailed", env.ADMIN_EMAIL, {
    name: user?.name ?? b.user_id,
    email: user?.email ?? "",
    date: formatMeeting(b.meeting1_at),
    attempts: row?.refund_attempts ?? 0,
    error: error.slice(0, 300),
    url: `${env.BETTER_AUTH_URL}/admin/uzytkownicy/${encodeURIComponent(b.user_id)}#lekcje`,
  }).catch((e) => console.error("[refund] e-mail admin", e));
}

/** Cron: ponowienie zwrotów, które się nie udały (do REFUND_MAX_ATTEMPTS). */
export async function retryTutorRefunds() {
  const { results } = await env.DB.prepare(
    `SELECT id, user_id FROM lesson_requests
     WHERE status = 'tutor_cancelled' AND refund_attempts > 0 AND refund_attempts < ? AND refund_alerted_at IS NULL LIMIT 20`,
  )
    .bind(maxAttempts())
    .all<{ id: number; user_id: string }>();
  let done = 0;
  for (const r of results) if ((await refundTutorCancelled(r.user_id, r.id).catch(() => "stripe")) === "done") done++;
  return { retried: results.length, done };
}

/** Kod promocyjny Stripe na część zwrotu opłaconą kodem (raz na lekcję: unikalny booking_id). */
async function issueRefundCredit(userId: string, purchaseId: number, bookingId: number, amount: number) {
  const code = `ZWROT-${randomChars(5)}`;
  await env.DB.prepare(
    `INSERT INTO refund_credits (user_id, purchase_id, booking_id, amount, code, status) VALUES (?, ?, ?, ?, ?, 'issuing')
     ON CONFLICT(booking_id) DO NOTHING`,
  )
    .bind(userId, purchaseId, bookingId, amount, code)
    .run();
  const row = await env.DB.prepare("SELECT id, code, status, expires_at FROM refund_credits WHERE booking_id = ?")
    .bind(bookingId)
    .first<{ id: number; code: string; status: string; expires_at: number | null }>();
  if (!row) return null;
  if (row.status === "issued") return { code: row.code, expires: row.expires_at ?? 0 };
  const user = await env.DB.prepare("SELECT id, name, email FROM users WHERE id = ?").bind(userId).first<{ id: string; name: string; email: string }>();
  if (!user) return null;
  const customer = await getOrCreateCustomer(user);
  const exp = new Date();
  exp.setMonth(exp.getMonth() + CREDIT_VALID_MONTHS);
  const expiresAt = Math.floor(exp.getTime() / 1000);
  const coupon = await stripe<{ id: string }>(
    "POST",
    "/coupons",
    {
      amount_off: amount,
      currency: "pln",
      duration: "once",
      max_redemptions: 1,
      name: `Zwrot ${row.code}`,
      metadata: { app: "jagadam", refund_credit_id: String(row.id) },
    },
    `refund-coupon-${row.id}`,
  );
  const promo = await stripe<{ id: string; expires_at: number }>(
    "POST",
    "/promotion_codes",
    {
      promotion: { type: "coupon", coupon: coupon.id },
      code: row.code,
      customer,
      max_redemptions: 1,
      expires_at: expiresAt,
      metadata: { app: "jagadam", refund_credit_id: String(row.id) },
    },
    `refund-promo-${row.id}`,
  );
  await env.DB.prepare(
    `UPDATE refund_credits SET status = 'issued', stripe_coupon_id = ?, stripe_promotion_code_id = ?, expires_at = ?
     WHERE id = ? AND status = 'issuing'`,
  )
    .bind(coupon.id, promo.id, promo.expires_at ?? expiresAt, row.id)
    .run();
  return { code: row.code, expires: promo.expires_at ?? expiresAt };
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function randomChars(n: number) {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return [...bytes].map((x) => ALPHABET[x % ALPHABET.length]).join("");
}
