-- Historia salda lekcji: skąd każda lekcja (zakup, nagroda, prezent) i kiedy ją odnotowano jako odbytą.
-- lesson_balance zostaje źródłem prawdy dla salda; każdy jego zapis ma tu wpis w tej samej transakcji.
CREATE TABLE lesson_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- purchase: zakup; refund: zwrot; referral: kod za polecenie; gift: prezent/korekta admina;
  -- used: odbyta lekcja; opening: stan sprzed prowadzenia historii.
  kind TEXT NOT NULL CHECK (kind IN ('purchase', 'refund', 'referral', 'gift', 'used', 'opening')),
  delta_total INTEGER NOT NULL DEFAULT 0,
  delta_used INTEGER NOT NULL DEFAULT 0,
  purchase_id INTEGER REFERENCES purchases(id) ON DELETE SET NULL,
  reward_id INTEGER REFERENCES referral_rewards(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX lesson_ledger_user_idx ON lesson_ledger(user_id, created_at);

-- Odtworzenie historii z tego, co już jest w bazie.
INSERT INTO lesson_ledger (user_id, kind, delta_total, purchase_id, created_at)
  SELECT user_id, 'purchase', lessons_granted, id, created_at FROM purchases
  WHERE lessons_granted > 0 AND user_id IN (SELECT user_id FROM lesson_balance);
INSERT INTO lesson_ledger (user_id, kind, delta_total, purchase_id, created_at)
  SELECT user_id, 'refund', -lessons_granted, id, COALESCE(refunded_at, created_at) FROM purchases
  WHERE lessons_granted > 0 AND status = 'refunded' AND user_id IN (SELECT user_id FROM lesson_balance);
INSERT INTO lesson_ledger (user_id, kind, delta_total, reward_id, created_at)
  SELECT ambassador_id, 'referral', 1, id, redeemed_at FROM referral_rewards WHERE redeemed_at IS NOT NULL;
-- Reszta (prezenty, korekty i odbyte lekcje sprzed historii) jednym wpisem, żeby suma zgadzała się z saldem.
INSERT INTO lesson_ledger (user_id, kind, delta_total, delta_used, created_at)
  SELECT b.user_id, 'opening',
         b.lessons_total - COALESCE((SELECT SUM(l.delta_total) FROM lesson_ledger l WHERE l.user_id = b.user_id), 0),
         b.lessons_used, b.updated_at
  FROM lesson_balance b
  WHERE b.lessons_used > 0
     OR b.lessons_total != COALESCE((SELECT SUM(l.delta_total) FROM lesson_ledger l WHERE l.user_id = b.user_id), 0);

-- Prośby kursantów o termin lekcji (przycisk „Umów lekcję”; e-mail do admina).
CREATE TABLE lesson_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX lesson_requests_user_idx ON lesson_requests(user_id, created_at);
