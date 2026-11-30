-- Etap 7, korekty (1.12.2026): dwa tryby zwrotu (odstąpienie 14 dni, zwrot z winy lektora) i zgoda przy zakupie.

-- Każdy zwrot częściowy z panelu (i ręczny ze Stripe) raz: refund_id ze Stripe jest kluczem.
-- Panel zapisuje go od razu po udanym zwrocie w Stripe; jeśli zapis w D1 się nie uda,
-- webhook charge.refunded dokańcza go z metadanych refundu (purchase_id, kind, lessons).
CREATE TABLE purchase_refunds (
  refund_id TEXT PRIMARY KEY,
  purchase_id INTEGER NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  -- withdrawal: odstąpienie w 14 dni; fault: z winy lektora (kwota admina); full: pełny zwrot (np. brak akceptacji
  -- rezerwacji); manual: zwrot zrobiony ręcznie w Stripe Dashboard.
  kind TEXT NOT NULL CHECK (kind IN ('withdrawal', 'fault', 'full', 'manual')),
  amount INTEGER NOT NULL, -- grosze
  lessons INTEGER NOT NULL DEFAULT 0, -- ile nieodbytych lekcji zabrano z salda
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX purchase_refunds_purchase_idx ON purchase_refunds(purchase_id);

-- Która zgoda była przy zakupie (podcast: treści cyfrowe; lessons: treści cyfrowe + usługa lekcji).
ALTER TABLE purchases ADD COLUMN consent_kind TEXT CHECK (consent_kind IN ('podcast', 'lessons'));

-- Lekcja umówiona w ramach zakupu (rezerwacja przy zakupie, Etap 8); przy zwrocie anulujemy najpierw te.
ALTER TABLE lesson_requests ADD COLUMN purchase_id INTEGER REFERENCES purchases(id) ON DELETE SET NULL;
