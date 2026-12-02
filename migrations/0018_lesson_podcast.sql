-- Każda rezerwacja lekcji wskazuje podcast, którego dotyczy (lektor widzi go w panelu, kalendarzu i e-mailach).
-- NULL tylko w starych wierszach (sprzed 0018) bez zakupu pojedynczego podcastu.
ALTER TABLE lesson_requests ADD COLUMN podcast_id TEXT;

-- „Podcast + lekcja”: podcast z zakupu.
UPDATE lesson_requests
SET podcast_id = (SELECT p.podcast_id FROM purchases p WHERE p.id = lesson_requests.purchase_id)
WHERE podcast_id IS NULL AND purchase_id IS NOT NULL;
