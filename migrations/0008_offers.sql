-- Flow 5: oferta indywidualna („Podcasty i lekcje specjalnie dla Ciebie”).
-- leads istnieje od 0001; dokładamy akceptację polityki prywatności i konto, z którego wysłano formularz.
-- Stare kolumny leads.offer_amount_pln / offer_url nie są używane: oferty są w osobnej tabeli
-- (do jednego zapytania może być kilka ofert, np. po korekcie ceny).
ALTER TABLE leads ADD COLUMN privacy_version TEXT;
ALTER TABLE leads ADD COLUMN user_id TEXT REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX leads_email_idx ON leads(email, created_at);

CREATE TABLE offers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
  -- Losowy, nieodgadywalny identyfikator w linku /oferta/<token>.
  token TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  amount_pln INTEGER NOT NULL CHECK (amount_pln > 0), -- w groszach
  lessons INTEGER NOT NULL DEFAULT 0,
  -- Istniejące podcasty nadawane od razu po płatności (JSON: lista _id z Sanity).
  podcast_ids TEXT NOT NULL DEFAULT '[]',
  -- Podcasty do przygotowania: admin przypisuje je do zakupu, gdy będą gotowe.
  custom_podcasts INTEGER NOT NULL DEFAULT 0,
  note TEXT, -- wiadomość lektora do prospekta (treść oferty, nie tekst interfejsu)
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'paid', 'cancelled', 'refunded')),
  -- Konto, które pierwsze przeszło do płatności: oferta jest do niego przypięta.
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  purchase_id INTEGER REFERENCES purchases(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  paid_at INTEGER
);
CREATE INDEX offers_lead_idx ON offers(lead_id);
CREATE INDEX offers_purchase_idx ON offers(purchase_id);

ALTER TABLE purchases ADD COLUMN offer_id INTEGER REFERENCES offers(id) ON DELETE SET NULL;
-- Jedna oferta → najwyżej jeden opłacony zakup (druga płatność trafia do needs_review).
CREATE UNIQUE INDEX purchases_one_offer_idx ON purchases(offer_id)
  WHERE offer_id IS NOT NULL AND status = 'paid';
