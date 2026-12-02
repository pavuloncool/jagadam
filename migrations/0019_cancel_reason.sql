-- Dlaczego rezerwacja została anulowana przez system: 'timeout' (brak decyzji lektora w 24 h) albo 'rejected'
-- (lektor odrzucił). Panel /admin/kalendarz pokazuje z tego „Lekcje niepotwierdzone – suma … zwrócona …”.
ALTER TABLE lesson_requests ADD COLUMN cancel_reason TEXT;
