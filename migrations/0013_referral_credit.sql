-- 1.12.2026: lekcja = jedno spotkanie 50', bez Kontynuacji, nowe polecenia („300 zł → 100 zł”).

-- Kontynuacji nie ma: indeks „jedna Kontynuacja na zakup” znika; kolumna base_purchase_id zostaje (stare dane).
DROP INDEX IF EXISTS purchases_one_continuation_idx;

-- Stare nagrody (kod na lekcję) usunięte z kodu. Dane testowe czyścimy; pustą tabelę zostawiamy,
-- bo wskazują na nią klucze obce w lesson_ledger i lesson_grants (zmiana wymagałaby przebudowy tabel).
UPDATE lesson_ledger SET reward_id = NULL WHERE reward_id IS NOT NULL;
UPDATE lesson_grants SET reward_id = NULL WHERE reward_id IS NOT NULL;
DELETE FROM referral_rewards;

-- Nagroda za polecenie: kod promocyjny Stripe na 100 zł dla ambasadora.
-- Jeden wiersz na poleconego (UNIQUE referee_id), decyzja po 30 dniach od referredAt (cron).
-- held: admin wstrzymał (podejrzenie polecenia samego siebie); issuing: kod w trakcie zakładania w Stripe;
-- issued: kod wydany; none: polecony nie wydał progu w 30 dniach.
CREATE TABLE referral_credits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ambassador_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  referee_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('held', 'issuing', 'issued', 'none')),
  spent INTEGER NOT NULL DEFAULT 0, -- grosze wydane przez poleconego w 30 dniach (w chwili decyzji)
  amount INTEGER,                   -- grosze, wartość kodu
  code TEXT UNIQUE,                 -- np. JULIA-7K2Q
  stripe_coupon_id TEXT,
  stripe_promotion_code_id TEXT,
  expires_at INTEGER,
  redeemed_at INTEGER,
  redeemed_purchase_id INTEGER REFERENCES purchases(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  decided_at INTEGER
);
CREATE INDEX referral_credits_ambassador_idx ON referral_credits(ambassador_id, status);

-- Sygnały do ręcznej oceny polecenia samego siebie (bez automatycznego blokowania).
-- IP z rejestracji tylko do tego celu; cron czyści je po 60 dniach.
ALTER TABLE users ADD COLUMN signupIp TEXT;
ALTER TABLE users ADD COLUMN signupIpAt DATE;
-- Odcisk karty z płatności (Stripe payment_method.card.fingerprint): porównanie ambasador ↔ polecony.
ALTER TABLE purchases ADD COLUMN card_fingerprint TEXT;
-- Kod polecający użyty przy tym zakupie.
ALTER TABLE purchases ADD COLUMN referral_credit_id INTEGER REFERENCES referral_credits(id) ON DELETE SET NULL;
