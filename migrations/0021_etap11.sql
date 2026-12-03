-- Etap 11 (3.12.2026): akceptacja automatyczna, anulowanie 12 h, odwołanie przez lektora z wyborem
-- (nowy termin albo zwrot), automatyczne rozliczenie lekcji, zgłoszenia i reklamacje, przedłużenie okna.
PRAGMA defer_foreign_keys = true;

-- Rezerwacje: nowy status tutor_cancelled (lektor odwołał; lekcja czeka na wybór kursanta: nowy termin albo
-- zwrot; zajmuje lekcję z salda, ale nie termin w kalendarzu). CHECK statusu zmienia się tylko przez przebudowę.
-- held: trzymane na czas płatności; pending: (do 3.12.2026) czekało na akceptację; scheduled: umówione;
-- done: rozliczone (odbyta); forfeited: przepadła (anulowanie < 12 h, nieobecność kursanta);
-- cancelled: anulowana (lekcja wraca do salda albo zabrana zwrotem); new: stara prośba o termin.
CREATE TABLE lesson_requests_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  status TEXT NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'held', 'pending', 'scheduled', 'done', 'cancelled', 'forfeited', 'tutor_cancelled')),
  meeting1_at TEXT,          -- czas lokalny Warszawy „YYYY-MM-DDTHH:MM”
  meeting2_at TEXT,          -- nieużywane od 1.12.2026 (lekcja = jedno spotkanie 50')
  updated_at INTEGER,
  purchase_id INTEGER REFERENCES purchases(id) ON DELETE SET NULL,
  start_ts INTEGER,          -- początek w UTC (s)
  day TEXT,                  -- dzień lokalny „YYYY-MM-DD” (limit lekcji dziennie)
  draft_id INTEGER REFERENCES checkout_drafts(id) ON DELETE SET NULL,
  hold_expires_at INTEGER,   -- held: do kiedy trzymamy (NULL = płatność asynchroniczna w toku)
  approval_deadline INTEGER, -- nieużywane od Etapu 11 (akceptacja automatyczna)
  reschedule_to TEXT,        -- nieużywane od Etapu 11 (zmiana terminu bez akceptacji)
  reschedule_ts INTEGER,
  reschedule_day TEXT,
  reschedule_count INTEGER NOT NULL DEFAULT 0, -- ile razy kursant zmienił termin (informacyjnie, bez limitu)
  notified_at INTEGER,       -- e-mail o przepadku / rozliczeniu wysłany
  decided_at INTEGER,
  gcal_synced_start INTEGER,
  ics_sent_start INTEGER,
  ics_seq INTEGER NOT NULL DEFAULT 0,
  podcast_id TEXT,
  cancel_reason TEXT,        -- tutor / tutor_absent / conflict (odwołanie), refund (zwrot po odwołaniu), restored
  tutor_cancelled_at INTEGER, -- odwołanie przez lektora: od kiedy okno zakupu jest wstrzymane
  settled_at INTEGER,        -- rozliczenie (automatyczne albo „Odbyta”): od tej chwili 72 h na zgłoszenie
  refund_attempts INTEGER NOT NULL DEFAULT 0, -- nieudane próby zwrotu po odwołaniu (D.1)
  refund_alerted_at INTEGER  -- e-mail „zwrot nieudany” do admin@ wysłany
);
INSERT INTO lesson_requests_new (id, user_id, message, created_at, status, meeting1_at, meeting2_at, updated_at, purchase_id,
    start_ts, day, draft_id, hold_expires_at, approval_deadline, reschedule_to, reschedule_ts, reschedule_day, reschedule_count,
    notified_at, decided_at, gcal_synced_start, ics_sent_start, ics_seq, podcast_id, cancel_reason)
  SELECT id, user_id, message, created_at, status, meeting1_at, meeting2_at, updated_at, purchase_id,
    start_ts, day, draft_id, hold_expires_at, approval_deadline, reschedule_to, reschedule_ts, reschedule_day, reschedule_count,
    notified_at, decided_at, gcal_synced_start, ics_sent_start, ics_seq, podcast_id, cancel_reason
  FROM lesson_requests;
DROP TABLE lesson_requests;
ALTER TABLE lesson_requests_new RENAME TO lesson_requests;
CREATE INDEX lesson_requests_user_idx ON lesson_requests(user_id, created_at);
CREATE INDEX lesson_requests_status_idx ON lesson_requests(status, user_id);
CREATE INDEX lesson_requests_start_idx ON lesson_requests(start_ts) WHERE status IN ('held', 'pending', 'scheduled');
CREATE INDEX lesson_requests_day_idx ON lesson_requests(day) WHERE status IN ('held', 'pending', 'scheduled');
CREATE INDEX lesson_requests_draft_idx ON lesson_requests(draft_id);
CREATE INDEX lesson_requests_purchase_idx ON lesson_requests(purchase_id);
CREATE UNIQUE INDEX lesson_requests_slot_idx ON lesson_requests(start_ts) WHERE status IN ('held', 'pending', 'scheduled');

-- Dane sprzed Etapu 11 (decyzja właściciela 3.12.2026, pyt. 12): rezerwacje czekające na akceptację stają się
-- umówione, otwarte prośby o zmianę terminu są akceptowane.
UPDATE lesson_requests SET status = 'scheduled', approval_deadline = NULL, decided_at = unixepoch(), updated_at = unixepoch()
  WHERE status = 'pending';
UPDATE lesson_requests SET meeting1_at = reschedule_to, start_ts = reschedule_ts, day = reschedule_day,
    reschedule_to = NULL, reschedule_ts = NULL, reschedule_day = NULL, decided_at = unixepoch(), updated_at = unixepoch()
  WHERE status = 'scheduled' AND reschedule_ts IS NOT NULL;

-- Historia salda: restored (lektor przywrócił przepadłą/rozliczoną lekcję), extended (przedłużenie okna zakupu).
CREATE TABLE lesson_ledger_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('purchase', 'refund', 'referral', 'gift', 'used', 'opening', 'expired', 'forfeited',
                                     'restored', 'extended')),
  delta_total INTEGER NOT NULL DEFAULT 0,
  delta_used INTEGER NOT NULL DEFAULT 0,
  purchase_id INTEGER REFERENCES purchases(id) ON DELETE SET NULL,
  reward_id INTEGER REFERENCES referral_rewards(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
INSERT INTO lesson_ledger_new (id, user_id, kind, delta_total, delta_used, purchase_id, reward_id, created_at)
  SELECT id, user_id, kind, delta_total, delta_used, purchase_id, reward_id, created_at FROM lesson_ledger;
DROP TABLE lesson_ledger;
ALTER TABLE lesson_ledger_new RENAME TO lesson_ledger;
CREATE INDEX lesson_ledger_user_idx ON lesson_ledger(user_id, created_at);

-- Zakup: potwierdzenie „kolejne terminy wybiorę sam” (pakiety) i ostatnie przedłużenie okna (limit raz na 12 tygodni).
ALTER TABLE purchases ADD COLUMN booking_consent_at INTEGER;
ALTER TABLE purchases ADD COLUMN extended_at INTEGER;

-- Okno 12 tygodni (decyzja 3.12.2026, pyt. 12): transze istniejących zakupów z lekcjami (bez ofert indywidualnych)
-- kończą się 12 tygodni od zakupu, nigdy wcześniej niż dotąd.
UPDATE lesson_grants
  SET expires_at = MAX(expires_at, (SELECT p.created_at FROM purchases p WHERE p.id = lesson_grants.purchase_id) + 84 * 86400)
  WHERE source = 'purchase' AND purchase_id IN (SELECT id FROM purchases WHERE product_type != 'custom_offer');

-- Zgłoszenia kursantów z licznikiem odpowiedzi (14 dni):
-- lesson: „lekcja się nie odbyła” (72 h od rozliczenia); complaint: reklamacja (tor 2, wpisuje admin albo kursant);
-- goodwill: wniosek o zwrot z dobrej woli (tor 3, do 28 dni od płatności); refund: zwrot po odwołaniu przez lektora,
-- którego system nie wykonał sam (oferta indywidualna, zakup do weryfikacji, błąd Stripe).
CREATE TABLE claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('lesson', 'complaint', 'goodwill', 'refund')),
  booking_id INTEGER REFERENCES lesson_requests(id) ON DELETE SET NULL,
  purchase_id INTEGER REFERENCES purchases(id) ON DELETE SET NULL,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'rejected')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  due_at INTEGER NOT NULL,       -- termin odpowiedzi (14 dni)
  alerted_at INTEGER,            -- alert „zostały 3 dni” wysłany
  decided_at INTEGER,
  decision_note TEXT
);
CREATE INDEX claims_status_idx ON claims(status, due_at);
CREATE INDEX claims_user_idx ON claims(user_id, created_at);
-- Jedno zgłoszenie „lekcja się nie odbyła” na lekcję.
CREATE UNIQUE INDEX claims_lesson_once_idx ON claims(booking_id) WHERE kind = 'lesson';

-- Kod na część zwrotu opłaconą kodem za polecenie (decyzja 3.12.2026, pyt. 6): kod promocyjny Stripe
-- przypisany do klienta, jednorazowy, ważny 3 miesiące; kursant wpisuje go na stronie płatności Stripe.
CREATE TABLE refund_credits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purchase_id INTEGER REFERENCES purchases(id) ON DELETE SET NULL,
  booking_id INTEGER REFERENCES lesson_requests(id) ON DELETE SET NULL,
  amount INTEGER NOT NULL,       -- grosze
  code TEXT UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('issuing', 'issued')),
  stripe_coupon_id TEXT,
  stripe_promotion_code_id TEXT,
  expires_at INTEGER,
  redeemed_at INTEGER,           -- użyty przy zakupie (checkbox na stronie zakupu, jak kod za polecenie)
  redeemed_purchase_id INTEGER REFERENCES purchases(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX refund_credits_booking_idx ON refund_credits(booking_id);

-- Rabat z kodu przy zakupie (Stripe total_details.amount_discount, grosze): przy zwrocie po odwołaniu lekcji
-- część opłacona kodem wraca jako nowy kod (refund_credits).
ALTER TABLE purchases ADD COLUMN discount_amount INTEGER NOT NULL DEFAULT 0;
