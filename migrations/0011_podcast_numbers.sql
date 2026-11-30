-- Krótki numer podcastu (P-001, P-002…) do kontaktu z kursantem i reklamacji.
-- _id z Sanity zostaje kluczem w całym systemie; numer tylko go wyświetla.
-- Numer nadaje się raz (lib/podcastNumber.ts, przy pierwszym wyświetleniu) i nigdy się nie zmienia.
CREATE TABLE podcast_numbers (
  number INTEGER PRIMARY KEY AUTOINCREMENT,
  podcast_id TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
