import { env } from "cloudflare:workers";

/**
 * Historia rezerwacji lekcji (migracja 0022): jedno miejsce zapisu zdarzeń z autorem i czasem.
 * Pierwsze zdarzenie („umówiona”) nie jest zapisywane; składamy je z lesson_requests.created_at.
 */
export type LessonEventKind =
  | "rescheduled"
  | "cancelled_student"
  | "cancelled_admin"
  | "forfeited_late_cancel"
  | "forfeited_no_show"
  | "forfeited"
  | "done"
  | "tutor_cancelled"
  | "conflict_cancelled"
  | "restored"
  | "refund"
  | "claim_opened"
  | "claim_accepted"
  | "claim_rejected";
export type LessonActor = "student" | "admin" | "tutor" | "cron" | "system";

export type LessonEvent = {
  id: number;
  booking_id: number;
  kind: LessonEventKind;
  actor: LessonActor;
  actor_user_id: string | null;
  note: string | null;
  created_at: number;
};

/** Zapis zdarzenia. Błąd zapisu nie psuje operacji na lekcji (tylko log). */
export async function recordEvent(e: {
  bookingId: number;
  userId: string;
  kind: LessonEventKind;
  actor: LessonActor;
  actorUserId?: string | null;
  note?: string | null;
}) {
  try {
    await env.DB.prepare(
      "INSERT INTO lesson_events (booking_id, user_id, kind, actor, actor_user_id, note) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(e.bookingId, e.userId, e.kind, e.actor, e.actorUserId ?? null, e.note ?? null)
      .run();
  } catch (err) {
    console.error("[lesson-events]", err);
  }
}

/** Zdarzenia rezerwacji (rosnąco), pogrupowane po `booking_id`. */
export async function listEvents(bookingIds: number[]) {
  const out = new Map<number, LessonEvent[]>();
  if (bookingIds.length === 0) return out;
  const { results } = await env.DB.prepare(
    `SELECT id, booking_id, kind, actor, actor_user_id, note, created_at FROM lesson_events
     WHERE booking_id IN (${bookingIds.map(() => "?").join(",")}) ORDER BY created_at, id`,
  )
    .bind(...bookingIds)
    .all<LessonEvent>();
  for (const r of results) (out.get(r.booking_id) ?? out.set(r.booking_id, []).get(r.booking_id)!).push(r);
  return out;
}
