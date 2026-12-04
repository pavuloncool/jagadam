import { env, waitUntil } from "cloudflare:workers";
import { CANCEL_NOTICE_SEC, getSettings, releaseStaleHoldsStmt } from "@/lib/calendar";
import { syncCalendars } from "@/lib/calendarSync";
import { sendTemplateEmail } from "@/lib/email";
import { formatDateTime } from "@/lib/format";
import { recordEvent, type LessonActor } from "@/lib/lessonEvents";
import { formatMeeting } from "@/lib/lessons";
import { bookingLines, podcastLabels } from "@/lib/ownedPodcasts";
import { getUser } from "@/lib/purchases";
import { eligibleGrants } from "@/lib/lessonScope";
import { effectiveWindowEnd } from "@/lib/validity";

/**
 * Rezerwacje lekcji (Etap 11, decyzje właściciela 3.12.2026):
 * - termin wybrany z kalendarza jest od razu umówiony (bez akceptacji lektora);
 * - kursant zmienia termin bez limitu i bez akceptacji, najpóźniej 12 h przed lekcją (moveBooking w lib/calendar.ts);
 * - kursant anuluje: ≥ 12 h przed → lekcja wraca do salda, < 12 h → przepada (e-mail od razu);
 * - nieobecność kursanta (lektor czekał LATE_GRACE_MIN) → przepada (e-mail od razu);
 * - lektor odwołuje (także „lektor nieobecny” i kolizja kalendarza przy płatności) → tutor_cancelled: kursant
 *   wybiera nowy termin (okno wstrzymane) albo zwrot za tę lekcję (lib/tutorRefund.ts);
 * - lekcja rozlicza się sama SETTLE_AFTER_MIN po planowanym końcu (cron); kursant ma REPORT_WINDOW_HOURS
 *   na zgłoszenie, że się nie odbyła (lib/claims.ts); lektor może przywrócić lekcję (restoreLesson).
 */

export type BookingRow = {
  id: number;
  user_id: string;
  status: string;
  meeting1_at: string;
  start_ts: number;
  purchase_id: number | null;
  draft_id: number | null;
  reschedule_count: number;
  podcast_id: string | null;
  cancel_reason: string | null;
  tutor_cancelled_at: number | null;
  settled_at: number | null;
  decided_at: number | null;
  refund_attempts: number;
  refund_alerted_at: number | null;
};

export type TutorCancelReason = "tutor" | "tutor_absent" | "conflict";

const now = () => Math.floor(Date.now() / 1000);

/** Po każdej zmianie terminu: kalendarz Google jagadam.online i zaproszenia kursanta (lib/calendarSync.ts). */
export const syncSoon = () => waitUntil(syncCalendars().catch((e) => console.error("[calendar-sync]", e)));
const url = (path: string) => `${env.BETTER_AUTH_URL}${path}`;
const log = (e: unknown) => console.error("[bookings]", e);

/** Koniec okna na rezerwację lekcji z salda: najpóźniejsza ważna transza z wolnymi lekcjami. */
export async function poolWindowEnd(userId: string, podcastId: string | null = null) {
  const grants = await eligibleGrants(userId, podcastId);
  const t = now();
  return grants.reduce((m, g) => Math.max(m, effectiveWindowEnd(g.expires_at, t)), 0);
}

/**
 * Koniec okna dla zmiany terminu: transza zakupu tej lekcji, a bez niej najpóźniejsza ważna transza.
 * Lekcja odwołana przez lektora: okno wstrzymane od odwołania, więc koniec przesuwa się o czas oczekiwania
 * (transze dostają to przesunięcie na stałe przy wyborze nowego terminu, pauseWindow).
 */
export async function rescheduleWindowEnd(userId: string, b: Pick<BookingRow, "status" | "purchase_id" | "tutor_cancelled_at">) {
  const pause = b.status === "tutor_cancelled" && b.tutor_cancelled_at ? Math.max(0, now() - b.tutor_cancelled_at) : 0;
  const row = await env.DB.prepare(
    `SELECT MAX(expires_at) AS e FROM lesson_grants
     WHERE user_id = ? AND qty > expired AND expires_at + ? > unixepoch() AND (? IS NULL OR purchase_id = ?)`,
  )
    .bind(userId, pause, b.purchase_id, b.purchase_id)
    .first<{ e: number | null }>();
  return row?.e ? effectiveWindowEnd(row.e) + pause : 0;
}

export async function getBooking(id: number) {
  return env.DB.prepare("SELECT * FROM lesson_requests WHERE id = ?").bind(id).first<BookingRow>();
}

/** Zużycie lekcji z salda z wpisem w historii (jeden batch; `kind`: used albo forfeited). */
function useStmts(userId: string, kind: "used" | "forfeited", bookingId: number) {
  return [
    env.DB.prepare(
      `UPDATE lesson_balance SET lessons_used = lessons_used + 1, updated_at = unixepoch()
       WHERE user_id = ? AND lessons_used < lessons_total AND changes() = 1`,
    ).bind(userId),
    env.DB.prepare(
      `INSERT INTO lesson_ledger (user_id, kind, delta_used, booking_id) SELECT ?, '${kind}', 1, ? WHERE changes() = 1`,
    ).bind(userId, bookingId),
  ];
}

/** Przepadek lekcji: status, zużycie z salda i wpis „forfeited” w historii (jeden batch). */
function forfeitStmts(b: BookingRow, statusFrom: string) {
  return [
    env.DB.prepare(
      `UPDATE lesson_requests SET status = 'forfeited', decided_at = unixepoch(), notified_at = unixepoch(), updated_at = unixepoch()
       WHERE id = ? AND status = ?`,
    ).bind(b.id, statusFrom),
    ...useStmts(b.user_id, "forfeited", b.id),
  ];
}

export type CancelResult = "cancelled" | "forfeited" | "none";

/**
 * Anulowanie przez kursanta: ≥ 12 h przed lekcją wraca do salda, < 12 h przed (albo po czasie) przepada
 * i liczy się jak odbyta. Kursant dostaje e-mail od razu (trwały nośnik), lektor informację.
 */
export async function cancelByStudent(userId: string, id: number): Promise<CancelResult> {
  const b = await getBooking(id);
  if (!b || b.user_id !== userId || !["pending", "scheduled"].includes(b.status)) return "none";
  const early = b.start_ts - now() >= CANCEL_NOTICE_SEC;
  if (early) {
    const res = await env.DB.prepare(
      `UPDATE lesson_requests SET status = 'cancelled', cancel_reason = 'student', decided_at = unixepoch(), updated_at = unixepoch()
       WHERE id = ? AND status = ?`,
    )
      .bind(id, b.status)
      .run();
    if (res.meta.changes !== 1) return "none";
    await recordEvent({ bookingId: id, userId, kind: "cancelled_student", actor: "student", actorUserId: userId });
  } else {
    const [res] = await env.DB.batch(forfeitStmts(b, b.status));
    if (res.meta.changes !== 1) return "none";
    await recordEvent({ bookingId: id, userId, kind: "forfeited_late_cancel", actor: "student", actorUserId: userId });
    waitUntil(notifyStudent("booking.forfeited", b, { date: formatMeeting(b.meeting1_at), ...reportVars() }).catch(log));
  }
  syncSoon();
  waitUntil(notifyAdmin(early ? "admin.bookingCancelled" : "admin.bookingForfeited", b).catch(log));
  return early ? "cancelled" : "forfeited";
}

/** Nieobecność kursanta (lektor czekał LATE_GRACE_MIN): lekcja przepada, e-mail do kursanta od razu. */
export async function markNoShow(id: number, by: { userId?: string } = {}) {
  const b = await getBooking(id);
  if (!b || b.status !== "scheduled") return false;
  const [res] = await env.DB.batch(forfeitStmts(b, "scheduled"));
  if (res.meta.changes !== 1) return false;
  await recordEvent({ bookingId: id, userId: b.user_id, kind: "forfeited_no_show", actor: "admin", actorUserId: by.userId });
  syncSoon();
  waitUntil(
    notifyStudent("booking.noShow", b, { date: formatMeeting(b.meeting1_at), late: env.LATE_GRACE_MIN, ...reportVars() }).catch(log),
  );
  return true;
}

// --- Rozliczenie ---------------------------------------------------------------------------

/**
 * Rozliczenie lekcji (automatyczne z crona albo „Odbyta” w panelu): status done, lekcja zużyta, e-mail
 * `booking.settled` z linkiem do zgłoszenia problemu (REPORT_WINDOW_HOURS). Zwraca false, gdy już rozliczona.
 */
export async function settleBooking(id: number, by: { userId?: string } = {}) {
  const b = await getBooking(id);
  if (!b || b.status !== "scheduled") return false;
  const [res] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE lesson_requests SET status = 'done', settled_at = unixepoch(), decided_at = unixepoch(),
         notified_at = unixepoch(), updated_at = unixepoch()
       WHERE id = ? AND status = 'scheduled'`,
    ).bind(id),
    ...useStmts(b.user_id, "used", b.id),
  ]);
  if (res.meta.changes !== 1) return false;
  await recordEvent({
    bookingId: id,
    userId: b.user_id,
    kind: "done",
    actor: by.userId ? "admin" : "cron",
    actorUserId: by.userId,
  });
  const until = now() + reportWindowSec();
  waitUntil(
    notifyStudent("booking.settled", b, {
      date: formatMeeting(b.meeting1_at),
      until: formatDateTime(until),
      hours: env.REPORT_WINDOW_HOURS,
      reportUrl: url(`/konto/zgloszenie/${b.id}`),
    }).catch(log),
  );
  return true;
}

export const reportWindowSec = () => (Number(env.REPORT_WINDOW_HOURS) || 72) * 3600;

/** Zmienne e-maili o przepadku/przywróceniu: link do zgłoszenia tej jednej lekcji i termin (od teraz). */
function reportVars() {
  return { until: formatDateTime(now() + reportWindowSec()), hours: env.REPORT_WINDOW_HOURS };
}

/** Moment, od którego liczy się okno zgłoszenia: rozliczenie (odbyta) albo przepadek. */
export const reportBase = (b: Pick<BookingRow, "status" | "settled_at" | "decided_at">) =>
  b.status === "done" ? b.settled_at : b.status === "forfeited" ? b.decided_at : null;

/** Przywrócenie lekcji (wyjątek na uznanie lektora): przepadła albo rozliczona lekcja wraca do salda. */
export async function restoreLesson(
  id: number,
  opts: { silent?: boolean; actor?: LessonActor; actorUserId?: string; note?: string } = {},
) {
  const b = await getBooking(id);
  if (!b || !["forfeited", "done"].includes(b.status)) return false;
  const [res] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE lesson_requests SET status = 'cancelled', cancel_reason = 'restored', decided_at = unixepoch(), updated_at = unixepoch()
       WHERE id = ? AND status IN ('forfeited', 'done')`,
    ).bind(id),
    env.DB.prepare(
      `UPDATE lesson_balance SET lessons_used = lessons_used - 1, updated_at = unixepoch()
       WHERE user_id = ? AND lessons_used > 0 AND changes() = 1`,
    ).bind(b.user_id),
    env.DB.prepare("INSERT INTO lesson_ledger (user_id, kind, delta_used, booking_id) SELECT ?, 'restored', -1, ? WHERE changes() = 1").bind(
      b.user_id,
      id,
    ),
  ]);
  if (res.meta.changes !== 1) return false;
  await recordEvent({
    bookingId: id,
    userId: b.user_id,
    kind: "restored",
    actor: opts.actor ?? "admin",
    actorUserId: opts.actorUserId,
    note: opts.note ?? null,
  });
  // silent: decyzję w sprawie zgłoszenia kursant dostaje osobnym e-mailem (lib/claims.ts).
  if (!opts.silent) waitUntil(notifyStudent("booking.restored", b, { date: formatMeeting(b.meeting1_at) }).catch(log));
  return true;
}

// --- Odwołanie przez lektora --------------------------------------------------------------

/**
 * Lektor odwołuje lekcję (karta kursanta, kalendarz, „lektor nieobecny”, kolizja z kalendarzem przy płatności).
 * Lekcja nie przepada: czeka na wybór kursanta w „Moje konto” (nowy termin albo zwrot), okno zakupu jest
 * wstrzymane od tej chwili. Kursant dostaje e-mail; przy kolizji (system) także lektor.
 */
export async function cancelByTutor(id: number, reason: TutorCancelReason, by: { userId?: string; student?: boolean } = {}) {
  const b = await getBooking(id);
  if (!b || !["pending", "scheduled"].includes(b.status)) return false;
  const res = await env.DB.prepare(
    `UPDATE lesson_requests SET status = 'tutor_cancelled', cancel_reason = ?, tutor_cancelled_at = unixepoch(),
       decided_at = unixepoch(), updated_at = unixepoch()
     WHERE id = ? AND status = ?`,
  )
    .bind(reason, id, b.status)
    .run();
  if (res.meta.changes !== 1) return false;
  await recordEvent({
    bookingId: id,
    userId: b.user_id,
    kind: reason === "conflict" ? "conflict_cancelled" : "tutor_cancelled",
    actor: reason === "conflict" ? "system" : by.student ? "student" : "admin",
    actorUserId: by.userId,
    note: reason === "tutor_absent" ? "tutor_absent" : null,
  });
  syncSoon();
  waitUntil(
    notifyStudent(reason === "conflict" ? "booking.conflictCancelled" : reason === "tutor_absent" ? "booking.tutorAbsent" : "booking.tutorCancelled", b, {
      date: formatMeeting(b.meeting1_at),
      choiceUrl: url(`/konto#lekcja-${b.id}`),
    }).catch(log),
  );
  if (reason === "conflict") waitUntil(notifyAdmin("admin.bookingConflict", b).catch(log));
  if (by.student) waitUntil(notifyAdmin("admin.tutorAbsentReported", b).catch(log));
  return true;
}

/**
 * Kursant zgłasza, że lektora nie ma na lekcji: od planowanego początku do rozliczenia (cron, SETTLE_AFTER_MIN po końcu).
 * Lekcja idzie ścieżką „lektor odwołuje” (kursant wybiera nowy termin albo zwrot), a lektor dostaje e-mail z prośbą
 * o sprawdzenie (kursant nie traci lekcji przez to, że nikogo nie było).
 */
export async function reportTutorAbsent(userId: string, id: number): Promise<boolean> {
  const b = await getBooking(id);
  if (!b || b.user_id !== userId || b.status !== "scheduled" || b.start_ts == null) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (b.start_ts > nowSec) return false;
  return cancelByTutor(id, "tutor_absent", { userId, student: true });
}

/**
 * Po płatności: terminy z zakupu są umówione od razu, ale kalendarz Google mógł się zmienić od wyboru terminu
 * (pamięć iCal 5 min, długa płatność BLIK/P24). Pobieramy iCal bez pamięci; termin, który koliduje z wydarzeniem
 * (z przerwą), idzie ścieżką „lektor odwołuje” (kursant wybiera nowy termin albo zwrot). Błąd iCal: lektor
 * dostaje e-mail, żeby sprawdził terminy sam (płatność już przyjęta, nie anulujemy w ciemno).
 */
export async function verifyPurchaseBookings(purchaseId: number) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM lesson_requests WHERE purchase_id = ? AND status = 'scheduled' ORDER BY start_ts",
  )
    .bind(purchaseId)
    .all<BookingRow>();
  if (results.length === 0) return { checked: 0, conflicts: 0 };
  const { googleBusy, CalendarUnavailable } = await import("@/lib/calendar");
  const s = await getSettings();
  const L = s.lesson_min * 60;
  const B = s.buffer_min * 60;
  let busy;
  try {
    busy = await googleBusy(results[0].start_ts - B, results[results.length - 1].start_ts + L + B, { fresh: true });
  } catch (e) {
    if (!(e instanceof CalendarUnavailable)) throw e;
    console.error("[bookings] iCal przy płatności niedostępny", purchaseId, e.message);
    waitUntil(notifyAdmin("admin.bookingUnverified", results[0], { dates: await bookingLines(results) }).catch(log));
    return { checked: results.length, conflicts: 0, unverified: true };
  }
  let conflicts = 0;
  for (const b of results) {
    if (busy.some((x) => x.start - B < b.start_ts + L && x.end + B > b.start_ts)) {
      if (await cancelByTutor(b.id, "conflict")) conflicts++;
    }
  }
  return { checked: results.length, conflicts };
}

// --- Cron (co 10 minut) -------------------------------------------------------------------

/**
 * - wygasłe trzymania terminów i szkice zakupu (porzucona płatność),
 * - rozliczenie lekcji SETTLE_AFTER_MIN po planowanym końcu (bez odhaczania przez lektora),
 * - alerty o zgłoszeniach i reklamacjach z kończącym się terminem odpowiedzi (lib/claims.ts).
 */
export async function bookingsCron() {
  await env.DB.batch([
    releaseStaleHoldsStmt(),
    env.DB.prepare("UPDATE checkout_drafts SET status = 'expired' WHERE status = 'open' AND expires_at < unixepoch() - 600"),
  ]);

  const s = await getSettings();
  const after = (s.lesson_min + (Number(env.SETTLE_AFTER_MIN) || 15)) * 60;
  const due = await env.DB.prepare(
    "SELECT id FROM lesson_requests WHERE status = 'scheduled' AND start_ts + ? <= unixepoch() ORDER BY start_ts LIMIT 50",
  )
    .bind(after)
    .all<{ id: number }>();
  let settled = 0;
  for (const { id } of due.results) {
    if (await settleBooking(id).catch((e) => (log(e), false))) settled++;
  }

  const { claimsCron } = await import("@/lib/claims");
  const claims = await claimsCron().catch((e: unknown) => (log(e), null));
  const { retryTutorRefunds } = await import("@/lib/tutorRefund");
  const refunds = await retryTutorRefunds().catch((e: unknown) => (log(e), null));
  // Kalendarze: zaległe i hurtowe zmiany (zwroty, anulowania w SQL).
  const calendars = await syncCalendars().catch((e) => {
    console.error("[calendar-sync]", e);
    return null;
  });
  return { settled, claims, refunds, calendars };
}

// --- E-maile ------------------------------------------------------------------------------

export async function notifyStudent(
  key: string,
  b: { id?: number; user_id: string; podcast_id?: string | null },
  vars: Record<string, string | number>,
) {
  const user = await getUser(b.user_id);
  if (!user) return;
  // Którego podcastu dotyczy lekcja („P-007 · Tytuł”), jak w e-mailach do admina; „—” w starych rezerwacjach.
  const podcast = b.podcast_id ? ((await podcastLabels([b.podcast_id])).get(b.podcast_id) ?? b.podcast_id) : "—";
  await sendTemplateEmail(key, user.email, {
    name: user.name,
    url: url(b.id ? `/konto#lekcja-${b.id}` : "/konto#lekcje"),
    reportUrl: b.id ? url(`/konto/zgloszenie/${b.id}`) : url("/konto#lekcje"),
    late: env.LATE_GRACE_MIN,
    podcast,
    ...vars,
  });
}

export async function notifyAdmin(
  key: string,
  b: { user_id: string; meeting1_at: string; podcast_id?: string | null },
  vars: Record<string, string | number> = {},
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
      podcast,
      url: url(`/admin/uzytkownicy/${encodeURIComponent(b.user_id)}#lekcje`),
      ...vars,
    },
    undefined,
    user.email,
  );
}
