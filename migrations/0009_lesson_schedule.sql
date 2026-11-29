-- Umówione lekcje: prośba o termin dostaje status i daty dwóch spotkań (50' + 30').
-- Daty jako czas lokalny Europe/Warsaw „YYYY-MM-DDTHH:MM” (tak jak wpisuje je admin).
-- new: prośba czeka na termin; scheduled: termin ustalony; done: lekcja odbyta (zużyta z salda);
-- cancelled: prośba/termin anulowane (saldo bez zmian). Wiersz może powstać też bez prośby (admin umawia sam).
ALTER TABLE lesson_requests ADD COLUMN status TEXT NOT NULL DEFAULT 'new'
  CHECK (status IN ('new', 'scheduled', 'done', 'cancelled'));
ALTER TABLE lesson_requests ADD COLUMN meeting1_at TEXT;
ALTER TABLE lesson_requests ADD COLUMN meeting2_at TEXT;
ALTER TABLE lesson_requests ADD COLUMN updated_at INTEGER;
CREATE INDEX lesson_requests_status_idx ON lesson_requests(status, user_id);
