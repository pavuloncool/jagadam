import { env } from "cloudflare:workers";
import { OPEN_LESSON_SQL } from "@/lib/lessonStatus";
import { allocateGrants, freeByExpiry, windowPending } from "@/lib/validity";

/**
 * Umawianie lekcji. Jedna lekcja = jedno spotkanie 50 minut (meeting1_at; meeting2_at nieużywane od 1.12.2026).
 * Wiersz `lesson_requests`: prośba kursanta albo termin wpisany przez admina.
 * Saldo zużywa rozliczenie („odbyta”, automatycznie po lekcji) albo przepadek; otwarte wpisy blokują lekcję w saldzie.
 */
export type LessonRow = {
  id: number;
  user_id: string;
  message: string | null;
  status: "new" | "held" | "pending" | "scheduled" | "done" | "cancelled" | "forfeited" | "tutor_cancelled";
  meeting1_at: string | null;
  start_ts: number | null;
  purchase_id: number | null;
  draft_id: number | null;
  approval_deadline: number | null;
  reschedule_to: string | null;
  reschedule_count: number;
  cancel_reason: string | null;
  tutor_cancelled_at: number | null;
  /** Podcast, którego dotyczy lekcja (NULL tylko w starych rezerwacjach). */
  podcast_id: string | null;
  created_at: number;
};

/** Czas lokalny z pola datetime-local: „2026-12-03T18:00”. */
export function isMeetingTime(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}:00Z`));
}

/** „3 grudnia 2026, 18:00” (czas zapisany jako lokalny, więc formatujemy bez przesunięcia strefy). */
export function formatMeeting(v: string) {
  return new Intl.DateTimeFormat("pl-PL", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(new Date(`${v}:00Z`));
}

/**
 * Saldo i otwarte wpisy kursanta: `booked` = umówione (wg terminu), `tutorCancelled` = odwołane przez lektora
 * (czekają na wybór kursanta), `pending` = stare prośby o termin (sprzed kalendarza),
 * `free` = „Saldo lekcji” (lekcje do umówienia).
 */
export async function getLessonState(userId: string) {
  const [balance, open, grants] = await Promise.all([
    env.DB.prepare("SELECT lessons_total, lessons_used FROM lesson_balance WHERE user_id = ?")
      .bind(userId)
      .first<{ lessons_total: number; lessons_used: number }>(),
    env.DB.prepare(
      `SELECT * FROM lesson_requests WHERE user_id = ? AND ${OPEN_LESSON_SQL}
       ORDER BY status = 'new', start_ts, created_at`,
    )
      .bind(userId)
      .all<LessonRow>(),
    allocateGrants(env.DB, userId),
  ]);
  const total = balance?.lessons_total ?? 0;
  const used = balance?.lessons_used ?? 0;
  const left = total - used;
  const scheduled = open.results.filter((r) => r.status === "scheduled");
  const booked = open.results.filter((r) => r.status === "scheduled" || r.status === "pending");
  const pending = open.results.filter((r) => r.status === "new");
  const tutorCancelled = open.results.filter((r) => r.status === "tutor_cancelled");
  return {
    total,
    used,
    left,
    scheduled,
    booked,
    pending,
    tutorCancelled,
    free: Math.min(Math.max(0, left - open.results.length), grants.filter((g) => !windowPending(g.expires_at)).reduce((s, g) => s + g.free, 0)),
    /** Lekcje do umówienia z datą ważności (umówienie przed tą datą chroni lekcję). */
    validity: freeByExpiry(grants),
    /** Wolne lekcje według zakupu (do pokazania osobno przy każdym źródle). */
    sources: grants.filter((g) => g.free > 0 && !windowPending(g.expires_at)).map((g) => ({ purchaseId: g.purchase_id, source: g.source, n: g.free, expiresAt: g.expires_at })),
  };
}

/** Warunek SQL: kursant `?` ma jeszcze lekcję bez terminu (umówione < pozostałe). Dwa parametry: user_id, user_id. */
export const CAN_SCHEDULE_SQL = `(SELECT COUNT(*) FROM lesson_requests WHERE user_id = ? AND ${OPEN_LESSON_SQL})
  < (SELECT lessons_total - lessons_used FROM lesson_balance WHERE user_id = ?)`;
