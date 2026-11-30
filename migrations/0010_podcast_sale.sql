-- Podcasty wystawione do sprzedaży przez admina. Brak wiersza = „w przygotowaniu”:
-- podcastu nie ma w katalogu, nie da się go kupić, wybrać z pakietu ani dodać do oferty.
-- Wystawić można tylko podcast z nagraniem i co najmniej jednym ćwiczeniem (pilnuje panel i lib/sale.ts).
CREATE TABLE podcast_sale (
  podcast_id TEXT PRIMARY KEY,
  on_sale_at INTEGER NOT NULL DEFAULT (unixepoch())
);
