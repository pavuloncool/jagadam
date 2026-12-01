-- Etap 9: koszyk podcastów z rabatem ilościowym (1.12.2026). Tylko podcasty z biblioteki.
CREATE TABLE cart_items (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  podcast_id TEXT NOT NULL,
  added_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (user_id, podcast_id)
);
