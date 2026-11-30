-- Ryzyka sprzedaży z góry (CLAUDE.md, „Decyzje: ważność, poziom, zwroty, spory”):
-- poziom kursanta, ważność lekcji i wyborów (3 mies.), transze lekcji, zwroty częściowe, spory Stripe.

-- Poziom: deklaruje kursant (rejestracja, „Moje konto”), potwierdza lektor (panel).
ALTER TABLE users ADD COLUMN level TEXT CHECK (level IN ('A2', 'B1', 'B2', 'C1'));
ALTER TABLE users ADD COLUMN levelDeclaredAt DATE;
ALTER TABLE users ADD COLUMN levelVerifiedAt DATE;

-- Wybory podcastów z pakietu / Kontynuacji ważne do expires_at.
ALTER TABLE podcast_picks ADD COLUMN expires_at INTEGER;
UPDATE podcast_picks SET expires_at =
  (SELECT unixepoch(p.created_at, 'unixepoch', '+3 months') FROM purchases p WHERE p.id = podcast_picks.purchase_id);

-- Zwrot częściowy (za niewykorzystane) i spór (chargeback).
ALTER TABLE purchases ADD COLUMN refunded_amount INTEGER NOT NULL DEFAULT 0; -- grosze
ALTER TABLE purchases ADD COLUMN dispute_status TEXT; -- open | won | lost | inny status Stripe

-- Ważność lekcji z oferty indywidualnej (miesiące; ustawia admin w ofercie).
ALTER TABLE offers ADD COLUMN validity_months INTEGER NOT NULL DEFAULT 3;

-- Transze lekcji: skąd lekcje i do kiedy ważne. Suma (qty - expired) = lesson_balance.lessons_total.
-- Lekcje odbyte i umówione/czekające na termin zużywają transze od najwcześniej wygasającej (lib/validity.ts).
CREATE TABLE lesson_grants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('purchase', 'referral', 'gift', 'opening')),
  qty INTEGER NOT NULL CHECK (qty >= 0),
  expired INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  purchase_id INTEGER REFERENCES purchases(id) ON DELETE SET NULL,
  reward_id INTEGER REFERENCES referral_rewards(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  CHECK (expired <= qty)
);
CREATE INDEX lesson_grants_user_idx ON lesson_grants(user_id, expires_at);
CREATE INDEX lesson_grants_purchase_idx ON lesson_grants(purchase_id);

-- Saldo sprzed transz: jedna transza ważna 3 miesiące od migracji.
INSERT INTO lesson_grants (user_id, source, qty, expires_at)
  SELECT user_id, 'opening', lessons_total, unixepoch('now', '+3 months') FROM lesson_balance WHERE lessons_total > 0;

-- Historia salda: nowy rodzaj wpisu „expired” (CHECK zmienia się tylko przez przebudowę tabeli).
CREATE TABLE lesson_ledger_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('purchase', 'refund', 'referral', 'gift', 'used', 'opening', 'expired')),
  delta_total INTEGER NOT NULL DEFAULT 0,
  delta_used INTEGER NOT NULL DEFAULT 0,
  purchase_id INTEGER REFERENCES purchases(id) ON DELETE SET NULL,
  reward_id INTEGER REFERENCES referral_rewards(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
INSERT INTO lesson_ledger_new SELECT id, user_id, kind, delta_total, delta_used, purchase_id, reward_id, created_at FROM lesson_ledger;
DROP TABLE lesson_ledger;
ALTER TABLE lesson_ledger_new RENAME TO lesson_ledger;
CREATE INDEX lesson_ledger_user_idx ON lesson_ledger(user_id, created_at);
