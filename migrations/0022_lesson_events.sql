-- Historia lekcji: każde zdarzenie rezerwacji (kto, kiedy, co) + powiązanie wpisów salda z rezerwacją.
-- `booked` nie jest zapisywane (pierwsze zdarzenie to lesson_requests.created_at, składane przy wyświetlaniu).
CREATE TABLE lesson_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL REFERENCES lesson_requests(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('rescheduled', 'cancelled_student', 'cancelled_admin', 'forfeited_late_cancel', 'forfeited_no_show',
                                     'forfeited', 'done', 'tutor_cancelled', 'conflict_cancelled', 'restored', 'refund',
                                     'claim_opened', 'claim_accepted', 'claim_rejected')),
  actor TEXT NOT NULL CHECK (actor IN ('student', 'admin', 'tutor', 'cron', 'system')),
  actor_user_id TEXT,
  note TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX lesson_events_booking_idx ON lesson_events(booking_id, created_at, id);
CREATE INDEX lesson_events_user_idx ON lesson_events(user_id, created_at);

ALTER TABLE lesson_ledger ADD COLUMN booking_id INTEGER REFERENCES lesson_requests(id) ON DELETE SET NULL;
CREATE INDEX lesson_ledger_booking_idx ON lesson_ledger(booking_id);

-- Uzupełnienie z tego, co wiadomo na pewno (bez zgadywania autora ani powodu przepadku).
INSERT INTO lesson_events (booking_id, user_id, kind, actor, created_at)
  SELECT id, user_id, 'done', 'cron', settled_at FROM lesson_requests WHERE status = 'done' AND settled_at IS NOT NULL;
INSERT INTO lesson_events (booking_id, user_id, kind, actor, created_at)
  SELECT id, user_id, 'forfeited', 'system', COALESCE(decided_at, updated_at) FROM lesson_requests WHERE status = 'forfeited';
INSERT INTO lesson_events (booking_id, user_id, kind, actor, created_at)
  SELECT id, user_id, CASE cancel_reason WHEN 'conflict' THEN 'conflict_cancelled' ELSE 'tutor_cancelled' END, 'tutor', tutor_cancelled_at
  FROM lesson_requests WHERE tutor_cancelled_at IS NOT NULL;
INSERT INTO lesson_events (booking_id, user_id, kind, actor, created_at)
  SELECT id, user_id, 'restored', 'admin', COALESCE(decided_at, updated_at) FROM lesson_requests
  WHERE status = 'cancelled' AND cancel_reason = 'restored';
