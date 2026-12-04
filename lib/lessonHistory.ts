import { env } from "cloudflare:workers";
import { reportBase, reportWindowSec } from "@/lib/bookings";
import { listEvents, type LessonEvent } from "@/lib/lessonEvents";
import { podcastLabels } from "@/lib/ownedPodcasts";

/**
 * Historia lekcji kursanta (zamknięte rezerwacje: odbyte, przepadłe, anulowane) ze zdarzeniami i statusem zgłoszenia.
 * Ten sam odczyt służy „Moje konto” i karcie kursanta w panelu admina. Otwarte rezerwacje (umówione, odwołane przez
 * lektora, czekające na wybór) mają własne bloki.
 */
export type HistoryRow = {
  id: number;
  meeting1_at: string;
  status: "done" | "forfeited" | "cancelled";
  cancel_reason: string | null;
  podcast: string | null;
  purchase_id: number | null;
  created_at: number;
  events: LessonEvent[];
  claim: { id: number; status: "open" | "accepted" | "rejected" } | null;
  /** Do kiedy kursant może zgłosić problem z tą lekcją (null: nie dotyczy albo okno minęło). */
  reportUntil: number | null;
};

export async function listLessonHistory(userId: string, limit = 60): Promise<HistoryRow[]> {
  const { results } = await env.DB.prepare(
    `SELECT id, status, meeting1_at, cancel_reason, podcast_id, purchase_id, settled_at, decided_at, created_at
     FROM lesson_requests
     WHERE user_id = ? AND status IN ('done', 'forfeited', 'cancelled') AND meeting1_at IS NOT NULL
     ORDER BY start_ts DESC, id DESC LIMIT ?`,
  )
    .bind(userId, limit)
    .all<{
      id: number;
      status: HistoryRow["status"];
      meeting1_at: string;
      cancel_reason: string | null;
      podcast_id: string | null;
      purchase_id: number | null;
      settled_at: number | null;
      decided_at: number | null;
      created_at: number;
    }>();
  if (results.length === 0) return [];
  const ids = results.map((r) => r.id);
  const [events, labels, claims] = await Promise.all([
    listEvents(ids),
    podcastLabels(results.map((r) => r.podcast_id)),
    env.DB.prepare(
      `SELECT id, booking_id, status FROM claims WHERE user_id = ? AND kind = 'lesson' AND booking_id IN (${ids.map(() => "?").join(",")})`,
    )
      .bind(userId, ...ids)
      .all<{ id: number; booking_id: number; status: "open" | "accepted" | "rejected" }>(),
  ]);
  const claimBy = new Map(claims.results.map((c) => [c.booking_id, c]));
  const nowSec = Math.floor(Date.now() / 1000);
  const closed = new Map(results.map((r) => [r.id, Math.max(r.settled_at ?? 0, r.decided_at ?? 0)]));
  const rows = results.map((r) => {
    const base = reportBase(r);
    const until = base ? base + reportWindowSec() : null;
    const claim = claimBy.get(r.id) ?? null;
    return {
      id: r.id,
      meeting1_at: r.meeting1_at,
      status: r.status,
      cancel_reason: r.cancel_reason,
      podcast: r.podcast_id ? (labels.get(r.podcast_id) ?? r.podcast_id) : null,
      purchase_id: r.purchase_id,
      created_at: r.created_at,
      events: events.get(r.id) ?? [],
      claim: claim ? { id: claim.id, status: claim.status } : null,
      reportUntil: until && until > nowSec && !claim ? until : null,
    };
  });
  // Najnowsze na górze wg ostatniego zdarzenia (anulowana lekcja z przyszłości nie wypycha dzisiejszych wpisów).
  const last = (r: HistoryRow) => Math.max(r.created_at, closed.get(r.id) ?? 0, ...r.events.map((e) => e.created_at));
  return rows.sort((a, b) => last(b) - last(a) || b.id - a.id);
}

/** Klucz etykiety wyniku rezerwacji: „odbyta”, „przepadła”, „anulowana …”. */
export const outcomeKey = (r: Pick<HistoryRow, "status" | "cancel_reason">) =>
  r.status === "cancelled"
    ? `cancelled_${["student", "restored", "refund"].includes(r.cancel_reason ?? "") ? r.cancel_reason : "other"}`
    : r.status;
