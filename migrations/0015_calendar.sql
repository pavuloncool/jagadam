-- Etap 8: kalendarz i zakup z rezerwacją (1.12.2026).
-- Grafik tygodniowy, wyjątki, ustawienia; rezerwacje w lesson_requests (trzymanie na czas płatności,
-- akceptacja w 24 h, zmiana terminu, przepadek); szkic zakupu (podcasty + terminy) przed Stripe Checkout.
-- Wybory podcastów po zakupie (podcast_picks) znikają: podcasty wybiera się przy zakupie.

-- Ustawienia kalendarza (jeden wiersz). Czas lokalny Warszawy.
CREATE TABLE schedule_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  step_min INTEGER NOT NULL DEFAULT 30,      -- krok siatki terminów
  buffer_min INTEGER NOT NULL DEFAULT 40,    -- przerwa przed i po lekcji (także wokół wydarzeń z Google)
  max_per_day INTEGER NOT NULL DEFAULT 6,
  lead_hours INTEGER NOT NULL DEFAULT 48,    -- minimalne wyprzedzenie rezerwacji
  lesson_min INTEGER NOT NULL DEFAULT 50,
  approval_hours INTEGER NOT NULL DEFAULT 24,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
INSERT INTO schedule_settings (id) VALUES (1);

-- Godziny pracy: dzień tygodnia (1 = poniedziałek … 7 = niedziela), od–do w minutach od północy.
CREATE TABLE schedule_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  start_min INTEGER NOT NULL CHECK (start_min BETWEEN 0 AND 1439),
  end_min INTEGER NOT NULL CHECK (end_min BETWEEN 1 AND 1440),
  CHECK (end_min > start_min)
);

-- Wyjątki (urlop, wolne godziny): przedział czasu lokalnego „YYYY-MM-DDTHH:MM” i to samo w UTC.
CREATE TABLE schedule_exceptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  start_local TEXT NOT NULL,
  end_local TEXT NOT NULL,
  start_ts INTEGER NOT NULL,
  end_ts INTEGER NOT NULL,
  note TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  CHECK (end_ts > start_ts)
);

-- Szkic zakupu: co kursant wybrał przed płatnością (podcasty, terminy, kod 100 zł). Metadane Checkout
-- niosą tylko draft_id (limit metadanych Stripe). status: open → paid | expired | cancelled.
CREATE TABLE checkout_drafts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product TEXT NOT NULL,
  podcast_ids TEXT NOT NULL DEFAULT '[]', -- JSON
  lessons INTEGER NOT NULL DEFAULT 0,
  amount INTEGER,                         -- grosze (koszyk: cena po rabacie liczona na serwerze)
  catalog_amount INTEGER,                 -- grosze, wartość katalogowa (koszyk: przed rabatem)
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'expired', 'cancelled')),
  stripe_session_id TEXT UNIQUE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX checkout_drafts_user_idx ON checkout_drafts(user_id, status);

-- Strażnik batcha: wstawienie wiersza z ok = 0 łamie CHECK i wycofuje cały batch (np. gdy nie udało się
-- zarezerwować wszystkich terminów naraz). Wiersz z ok = 1 kasujemy w tym samym batchu.
CREATE TABLE batch_guard (ok INTEGER NOT NULL CHECK (ok = 1));

-- Rezerwacje: przebudowa lesson_requests (CHECK statusu zmienia się tylko przez przebudowę).
-- held: trzymane na czas płatności (hold_expires_at); pending: opłacone, czeka na akceptację (approval_deadline);
-- scheduled: zaakceptowane; done: odbyta; forfeited: przepadła (anulowanie < 24 h, nieobecność);
-- cancelled: anulowana (lekcja wraca do puli albo zakup zwrócony); new: stara prośba o termin (bez kalendarza).
CREATE TABLE lesson_requests_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  status TEXT NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'held', 'pending', 'scheduled', 'done', 'cancelled', 'forfeited')),
  meeting1_at TEXT,          -- czas lokalny Warszawy „YYYY-MM-DDTHH:MM”
  meeting2_at TEXT,          -- nieużywane od 1.12.2026 (lekcja = jedno spotkanie 50')
  updated_at INTEGER,
  purchase_id INTEGER REFERENCES purchases(id) ON DELETE SET NULL,
  start_ts INTEGER,          -- początek w UTC (s)
  day TEXT,                  -- dzień lokalny „YYYY-MM-DD” (limit lekcji dziennie)
  draft_id INTEGER REFERENCES checkout_drafts(id) ON DELETE SET NULL,
  hold_expires_at INTEGER,   -- held: do kiedy trzymamy (NULL = płatność asynchroniczna w toku)
  approval_deadline INTEGER, -- pending: do kiedy admin decyduje
  reschedule_to TEXT,        -- prośba o zmianę terminu: nowy czas lokalny
  reschedule_ts INTEGER,
  reschedule_day TEXT,
  reschedule_count INTEGER NOT NULL DEFAULT 0,
  notified_at INTEGER,       -- forfeited: e-mail 10 min po planowanym początku wysłany
  decided_at INTEGER
);
INSERT INTO lesson_requests_new (id, user_id, message, created_at, status, meeting1_at, meeting2_at, updated_at, purchase_id,
                                 start_ts, day)
  SELECT id, user_id, message, created_at, status, meeting1_at, meeting2_at, updated_at, purchase_id,
         -- dane sprzed kalendarza (testowe): czas zimowy Warszawy (UTC+1)
         CASE WHEN meeting1_at IS NOT NULL THEN unixepoch(meeting1_at) - 3600 END,
         substr(meeting1_at, 1, 10)
  FROM lesson_requests;
DROP TABLE lesson_requests;
ALTER TABLE lesson_requests_new RENAME TO lesson_requests;
CREATE INDEX lesson_requests_user_idx ON lesson_requests(user_id, created_at);
CREATE INDEX lesson_requests_status_idx ON lesson_requests(status, user_id);
CREATE INDEX lesson_requests_start_idx ON lesson_requests(start_ts) WHERE status IN ('held', 'pending', 'scheduled');
CREATE INDEX lesson_requests_day_idx ON lesson_requests(day) WHERE status IN ('held', 'pending', 'scheduled');
CREATE INDEX lesson_requests_draft_idx ON lesson_requests(draft_id);
CREATE INDEX lesson_requests_purchase_idx ON lesson_requests(purchase_id);
-- Ten sam początek nie może być zajęty dwa razy (dodatkowo do sprawdzania nakładania się w SQL).
CREATE UNIQUE INDEX lesson_requests_slot_idx ON lesson_requests(start_ts) WHERE status IN ('held', 'pending', 'scheduled');

-- Historia salda: rodzaj „forfeited” (przepadła: anulowanie < 24 h, nieobecność).
CREATE TABLE lesson_ledger_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('purchase', 'refund', 'referral', 'gift', 'used', 'opening', 'expired', 'forfeited')),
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

-- Wybory podcastów po zakupie znikają (dane testowe). Dostępy już wybrane zostają w entitlements.
DROP TABLE podcast_picks;
