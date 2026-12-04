-- Oferta indywidualna z podcastami na zamówienie: okno lekcji startuje od dostarczenia pierwszego podcastu.
-- Do tego czasu transza lesson_grants ma datę końca = znacznik (WINDOW_PENDING w lib/validity.ts).
ALTER TABLE offers ADD COLUMN window_started_at INTEGER;
