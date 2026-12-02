import { env, waitUntil } from "cloudflare:workers";
import { CANCEL_NOTICE_SEC, releaseStaleHoldsStmt } from "@/lib/calendar";
import { syncCalendars } from "@/lib/calendarSync";
import { sendTemplateEmail } from "@/lib/email";
import { formatMeeting } from "@/lib/lessons";
import { bookingLines, podcastLabels } from "@/lib/ownedPodcasts";
import { getUser } from "@/lib/purchases";
import { fullRefund } from "@/lib/refunds";
import { formatPLN } from "@/lib/stripe";
import { allocateGrants } from "@/lib/validity";

/**
 * Rezerwacje lekcji po zakupie (Etap 8, decyzje właściciela 1.12.2026):
 * - akceptacja lektora w 24 h; odrzucenie albo brak decyzji przy rezerwacji z zakupu = pełny zwrot zakupu;
 *   przy rezerwacji z puli (prezent, oferta, lekcja zwolniona anulowaniem) = anulowanie, lekcja wraca do puli;
 * - kursant anuluje w „Moje konto”: ≥ 24 h przed → lekcja wraca do puli, < 24 h → przepada;
 *   nieobecność (admin) = przepada; e-mail o przepadku 10 min po planowanym początku;
 * - zmiana terminu: ≥ 24 h przed, raz na lekcję, za akceptacją (do decyzji obowiązuje stary termin).
 */

export type BookingRow = {
  id: number;
  user_id: string;
  status: string;
  meeting1_at: string;
  start_ts: number;
  purchase_id: number | null;
  draft_id: number | null;
  approval_deadline: number | null;
  reschedule_to: string | null;
  reschedule_ts: number | null;
  reschedule_count: number;
  podcast_id: string | null;
};

const now = () => Math.floor(Date.now() / 1000);

/** Po każdej zmianie terminu: kalendarz Google jagadam.online i zaproszenia kursanta (lib/calendarSync.ts). */
export const syncSoon = () => waitUntil(syncCalendars().catch((e) => console.error("[calendar-sync]", e)));
const url = (path: string) => `${env.BETTER_AUTH_URL}${path}`;

/** Koniec okna na rezerwację lekcji z puli: najpóźniejsza ważna transza z wolnymi lekcjami. */
export async function poolWindowEnd(userId: string) {
  const grants = await allocateGrants(env.DB, userId);
  const t = now();
  return grants.filter((g) => g.free > 0 && g.expires_at > t).reduce((m, g) => Math.max(m, g.expires_at), 0);
}

/** Koniec okna dla zmiany terminu: transza zakupu tej lekcji, a bez niej najpóźniejsza ważna transza. */
export async function rescheduleWindowEnd(userId: string, b: Pick<BookingRow, "purchase_id">) {
  const row = await env.DB.prepare(
    `SELECT MAX(expires_at) AS e FROM lesson_grants
     WHERE user_id = ? AND qty > expired AND expires_at > unixepoch() AND (? IS NULL OR purchase_id = ?)`,
  )
    .bind(userId, b.purchase_id, b.purchase_id)
    .first<{ e: number | null }>();
  return row?.e ?? 0;
}

export async function getBooking(id: number) {
  return env.DB.prepare("SELECT * FROM lesson_requests WHERE id = ?").bind(id).first<BookingRow>();
}

/** Przepadek lekcji: status, zużycie z salda i wpis „forfeited” w historii (jeden batch). */
function forfeitStmts(b: BookingRow, statusFrom: string) {
  return [
    env.DB.prepare(
      `UPDATE lesson_requests SET status = 'forfeited', decided_at = unixepoch(), updated_at = unixepoch()
       WHERE id = ? AND status = ?`,
    ).bind(b.id, statusFrom),
    env.DB.prepare(
      `UPDATE lesson_balance SET lessons_used = lessons_used + 1, updated_at = unixepoch()
       WHERE user_id = ? AND lessons_used < lessons_total AND changes() = 1`,
    ).bind(b.user_id),
    env.DB.prepare(
      "INSERT INTO lesson_ledger (user_id, kind, delta_used) SELECT ?, 'forfeited', 1 WHERE changes() = 1",
    ).bind(b.user_id),
  ];
}

export type CancelResult = "cancelled" | "forfeited" | "none";

/**
 * Anulowanie przez kursanta: ≥ 24 h przed lekcją wraca do puli (rezerwacja czekająca na akceptację też),
 * < 24 h przed (albo po czasie) lekcja przepada. Admin dostaje e-mail.
 */
export async function cancelByStudent(userId: string, id: number): Promise<CancelResult> {
  const b = await getBooking(id);
  if (!b || b.user_id !== userId || !["pending", "scheduled"].includes(b.status)) return "none";
  const early = b.start_ts - now() >= CANCEL_NOTICE_SEC;
  if (early || b.status === "pending") {
    const res = await env.DB.prepare(
      `UPDATE lesson_requests SET status = 'cancelled', reschedule_to = NULL, reschedule_ts = NULL, reschedule_day = NULL,
         decided_at = unixepoch(), updated_at = unixepoch()
       WHERE id = ? AND status = ?`,
    )
      .bind(id, b.status)
      .run();
    if (res.meta.changes !== 1) return "none";
  } else {
    const [res] = await env.DB.batch(forfeitStmts(b, b.status));
    if (res.meta.changes !== 1) return "none";
  }
  const result = early || b.status === "pending" ? "cancelled" : "forfeited";
  syncSoon();
  // Anulowanie ≥ 24 h: lekcja wraca do puli; < 24 h: przepada (osobne szablony e-maili do admina).
  waitUntil(
    notifyAdmin(result === "cancelled" ? "admin.bookingCancelled" : "admin.bookingForfeited", b).catch((e) =>
      console.error("[bookings]", e),
    ),
  );
  return result;
}

/** Nieobecność (admin): lekcja przepada; e-mail do kursanta 10 min po planowanym początku (cron). */
export async function markNoShow(id: number) {
  const b = await getBooking(id);
  if (!b || b.status !== "scheduled") return false;
  const [res] = await env.DB.batch(forfeitStmts(b, "scheduled"));
  syncSoon();
  return res.meta.changes === 1;
}

// --- Decyzje lektora --------------------------------------------------------------------

/** Akceptacja rezerwacji (jednej albo wszystkich z tego samego zakupu). */
export async function acceptBooking(id: number) {
  const b = await getBooking(id);
  if (!b || b.status !== "pending") return 0;
  const { results } = await env.DB.prepare(
    `UPDATE lesson_requests SET status = 'scheduled', approval_deadline = NULL, decided_at = unixepoch(), updated_at = unixepoch()
     WHERE status = 'pending' AND (id = ?1 OR (?2 IS NOT NULL AND draft_id = ?2))
     RETURNING meeting1_at, podcast_id`,
  )
    .bind(id, b.draft_id)
    .all<{ meeting1_at: string; podcast_id: string | null }>();
  if (results.length > 0) {
    syncSoon();
    waitUntil(notifyStudent("booking.accepted", b, { dates: await bookingLines(results) }).catch((e) => console.error("[bookings]", e)));
  }
  return results.length;
}

/**
 * Odrzucenie (albo brak decyzji w 24 h). Rezerwacja z zakupu (draft_id) → pełny zwrot zakupu z winy lektora
 * (cofa podcasty, lekcje i wszystkie terminy tego zakupu). Rezerwacja z puli → anulowana, lekcja wraca do puli.
 */
export async function rejectBooking(id: number, reason: "rejected" | "timeout") {
  const b = await getBooking(id);
  if (!b || b.status !== "pending") return "none" as const;
  if (b.draft_id && b.purchase_id) {
    const dates = await env.DB.prepare(
      "SELECT meeting1_at, podcast_id FROM lesson_requests WHERE draft_id = ? AND status IN ('pending', 'scheduled') ORDER BY start_ts",
    )
      .bind(b.draft_id)
      .all<{ meeting1_at: string; podcast_id: string | null }>();
    const dateLines = await bookingLines(dates.results);
    const paid = await env.DB.prepare("SELECT amount_pln - refunded_amount AS left FROM purchases WHERE id = ?")
      .bind(b.purchase_id)
      .first<{ left: number }>();
    const r = await fullRefund(b.purchase_id);
    if (r !== "done") return r;
    // Powód anulowania (panel kalendarza: „Lekcje niepotwierdzone – suma … zwrócona …”).
    await env.DB.prepare(
      `UPDATE lesson_requests SET cancel_reason = ?, decided_at = COALESCE(decided_at, unixepoch())
       WHERE draft_id = ? AND status = 'cancelled' AND cancel_reason IS NULL`,
    )
      .bind(reason, b.draft_id)
      .run();
    syncSoon();
    const amount = formatPLN(paid?.left ?? 0);
    waitUntil(notifyStudent(`booking.${reason}`, b, { dates: dateLines, amount }).catch((e) => console.error("[bookings]", e)));
    // Brak decyzji: lektor nic nie kliknął, więc musi się dowiedzieć o zwrocie z e-maila.
    if (reason === "timeout") {
      waitUntil(notifyAdmin("admin.bookingTimeout", b, { dates: dateLines, amount }).catch((e) => console.error("[bookings]", e)));
    }
    return "refunded" as const;
  }
  const res = await env.DB.prepare(
    `UPDATE lesson_requests SET status = 'cancelled', cancel_reason = ?, decided_at = unixepoch(), updated_at = unixepoch()
     WHERE id = ? AND status = 'pending'`,
  )
    .bind(reason, id)
    .run();
  if (res.meta.changes === 1) {
    waitUntil(notifyStudent("booking.rejectedPool", b, { date: formatMeeting(b.meeting1_at) }).catch((e) => console.error("[bookings]", e)));
    if (reason === "timeout") {
      waitUntil(notifyAdmin("admin.bookingTimeoutPool", b).catch((e) => console.error("[bookings]", e)));
    }
  }
  return "cancelled" as const;
}

/** Decyzja o zmianie terminu: akceptacja przenosi lekcję, odrzucenie zostawia stary termin (druga zmiana niemożliwa). */
export async function decideReschedule(id: number, accept: boolean) {
  const b = await getBooking(id);
  if (!b || b.status !== "scheduled" || !b.reschedule_ts || !b.reschedule_to) return false;
  const res = await env.DB.prepare(
    accept
      ? `UPDATE lesson_requests SET meeting1_at = reschedule_to, start_ts = reschedule_ts, day = reschedule_day,
           reschedule_to = NULL, reschedule_ts = NULL, reschedule_day = NULL, decided_at = unixepoch(), updated_at = unixepoch()
         WHERE id = ? AND reschedule_ts IS NOT NULL`
      : `UPDATE lesson_requests SET reschedule_to = NULL, reschedule_ts = NULL, reschedule_day = NULL,
           decided_at = unixepoch(), updated_at = unixepoch()
         WHERE id = ? AND reschedule_ts IS NOT NULL`,
  )
    .bind(id)
    .run();
  if (res.meta.changes === 1) {
    syncSoon();
    waitUntil(
      notifyStudent(accept ? "booking.rescheduleAccepted" : "booking.rescheduleRejected", b, {
        from: formatMeeting(b.meeting1_at),
        to: formatMeeting(b.reschedule_to),
      }).catch((e) => console.error("[bookings]", e)),
    );
  }
  return res.meta.changes === 1;
}

// --- Cron (co 10 minut) -------------------------------------------------------------------

/**
 * - wygasłe trzymania terminów i szkice zakupu (porzucona płatność),
 * - rezerwacje bez decyzji po 24 h: pełny zwrot (z zakupu) albo powrót do puli,
 * - prośby o zmianę terminu bez decyzji do starego terminu: odrzucone (obowiązuje stary termin),
 * - e-mail o przepadłej lekcji 10 min po jej planowanym początku.
 */
export async function bookingsCron() {
  await env.DB.batch([
    releaseStaleHoldsStmt(),
    env.DB.prepare("UPDATE checkout_drafts SET status = 'expired' WHERE status = 'open' AND expires_at < unixepoch() - 600"),
  ]);

  const overdue = await env.DB.prepare(
    `SELECT MIN(id) AS id FROM lesson_requests WHERE status = 'pending' AND approval_deadline < unixepoch()
     GROUP BY COALESCE(draft_id, -id) LIMIT 20`,
  ).all<{ id: number }>();
  let refunded = 0;
  for (const { id } of overdue.results) {
    const r = await rejectBooking(id, "timeout").catch((e) => {
      console.error("[bookings] auto-zwrot", id, e);
      return "error";
    });
    if (r === "refunded" || r === "cancelled") refunded++;
  }

  const stale = await env.DB.prepare(
    "SELECT id FROM lesson_requests WHERE status = 'scheduled' AND reschedule_ts IS NOT NULL AND start_ts <= unixepoch() LIMIT 50",
  ).all<{ id: number }>();
  for (const { id } of stale.results) await decideReschedule(id, false);

  const forfeited = await env.DB.prepare(
    `UPDATE lesson_requests SET notified_at = unixepoch()
     WHERE status = 'forfeited' AND notified_at IS NULL AND start_ts + 600 <= unixepoch()
     RETURNING id, user_id, meeting1_at`,
  ).all<{ id: number; user_id: string; meeting1_at: string }>();
  for (const b of forfeited.results) {
    await notifyStudent("booking.forfeited", b, { date: formatMeeting(b.meeting1_at) }).catch((e) => console.error("[bookings]", e));
  }
  // Kalendarze: zaległe i hurtowe zmiany (zwroty, anulowania w SQL).
  const calendars = await syncCalendars().catch((e) => {
    console.error("[calendar-sync]", e);
    return null;
  });
  return { overdue: refunded, staleReschedules: stale.results.length, forfeitEmails: forfeited.results.length, calendars };
}

// --- E-maile ------------------------------------------------------------------------------

async function notifyStudent(key: string, b: { user_id: string }, vars: Record<string, string>) {
  const user = await getUser(b.user_id);
  if (!user) return;
  await sendTemplateEmail(key, user.email, { name: user.name, url: url("/konto#lekcje"), ...vars });
}

export async function notifyAdmin(
  key: string,
  b: { user_id: string; meeting1_at: string; reschedule_to?: string | null; podcast_id?: string | null },
  vars: Record<string, string> = {},
) {
  const user = await getUser(b.user_id);
  if (!user) return;
  // Którego podcastu dotyczy lekcja („P-007 · Tytuł”); „—” w starych rezerwacjach bez podcastu.
  const podcast = b.podcast_id ? ((await podcastLabels([b.podcast_id])).get(b.podcast_id) ?? b.podcast_id) : "—";
  await sendTemplateEmail(
    key,
    env.CONTACT_EMAIL,
    {
      name: user.name,
      email: user.email,
      date: formatMeeting(b.meeting1_at),
      to: b.reschedule_to ? formatMeeting(b.reschedule_to) : "",
      podcast,
      url: url("/admin/kalendarz"),
      ...vars,
    },
    undefined,
    user.email,
  );
}
