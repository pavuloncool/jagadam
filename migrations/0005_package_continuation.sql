-- Flow 2 v2: pakiet 549 zł, Kontynuacja 400 zł (po zakupie „Podcast + lekcja”), wybór podcastów z pakietu.
--
-- purchases trzeba przebudować: SQLite nie pozwala zmienić CHECK(status) przez ALTER.
-- DROP TABLE purchases uruchamia akcje kluczy obcych (ON DELETE SET NULL w entitlements
-- i referral_rewards), więc powiązania zapamiętujemy i odtwarzamy po przebudowie.

PRAGMA defer_foreign_keys = true;

CREATE TABLE _ent_purchase_backup AS
  SELECT id, purchase_id FROM entitlements WHERE purchase_id IS NOT NULL;
CREATE TABLE _ref_purchase_backup AS
  SELECT id, purchase_id FROM referral_rewards WHERE purchase_id IS NOT NULL;

CREATE TABLE purchases_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stripe_session_id TEXT NOT NULL UNIQUE,
  stripe_payment_intent TEXT,
  product_type TEXT NOT NULL,
  amount_pln INTEGER NOT NULL, -- w groszach
  -- needs_review: opłacone, ale niczego nie nadano (np. druga Kontynuacja na ten sam zakup); decyduje admin.
  status TEXT NOT NULL CHECK (status IN ('paid', 'refunded', 'needs_review')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  podcast_id TEXT,
  lessons_granted INTEGER NOT NULL DEFAULT 0,
  digital_consent_at INTEGER,
  refunded_at INTEGER,
  -- Kontynuacja: zakup „Podcast + lekcja”, na podstawie którego ją kupiono.
  base_purchase_id INTEGER REFERENCES purchases_new(id)
);

INSERT INTO purchases_new (id, user_id, stripe_session_id, stripe_payment_intent, product_type, amount_pln, status,
                           created_at, podcast_id, lessons_granted, digital_consent_at, refunded_at)
  SELECT id, user_id, stripe_session_id, stripe_payment_intent, product_type, amount_pln, status,
         created_at, podcast_id, lessons_granted, digital_consent_at, refunded_at
  FROM purchases;

DROP TABLE purchases;
ALTER TABLE purchases_new RENAME TO purchases;

CREATE INDEX purchases_user_idx ON purchases(user_id);
CREATE INDEX purchases_pi_idx ON purchases(stripe_payment_intent);
-- Jeden zakup „Podcast + lekcja” → najwyżej jedna opłacona Kontynuacja (zwrot ją zwalnia).
CREATE UNIQUE INDEX purchases_one_continuation_idx ON purchases(base_purchase_id)
  WHERE base_purchase_id IS NOT NULL AND status = 'paid';

UPDATE entitlements
  SET purchase_id = (SELECT b.purchase_id FROM _ent_purchase_backup b WHERE b.id = entitlements.id)
  WHERE id IN (SELECT id FROM _ent_purchase_backup);
UPDATE referral_rewards
  SET purchase_id = (SELECT b.purchase_id FROM _ref_purchase_backup b WHERE b.id = referral_rewards.id)
  WHERE id IN (SELECT id FROM _ref_purchase_backup);
DROP TABLE _ent_purchase_backup;
DROP TABLE _ref_purchase_backup;

-- Wybory podcastów z pakietu (4) lub Kontynuacji (3).
CREATE TABLE podcast_picks (
  purchase_id INTEGER PRIMARY KEY REFERENCES purchases(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  picks_total INTEGER NOT NULL,
  picks_used INTEGER NOT NULL DEFAULT 0,
  CHECK (picks_used <= picks_total)
);
CREATE INDEX podcast_picks_user_idx ON podcast_picks(user_id);
