-- Rodzaj zapytania: 'offer' (formularz „Podcasty i lekcje specjalnie dla Ciebie”, Flow 5) albo 'level'
-- (kursant wybrał przy rejestracji „Zgłoś się do nas” i prosi o ustalenie poziomu z „Moje konto”).
-- Zgłoszenie poziomu: status 'new' → 'closed' (lektor ustawił poziom w karcie kursanta).
ALTER TABLE leads ADD COLUMN kind TEXT NOT NULL DEFAULT 'offer';
ALTER TABLE leads ADD COLUMN phone TEXT;
ALTER TABLE leads ADD COLUMN contact_pref TEXT;
CREATE INDEX leads_level_open ON leads (user_id) WHERE kind = 'level' AND status = 'new';
