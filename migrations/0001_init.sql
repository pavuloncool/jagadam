-- Etap 0: schemat startowy.
-- Tabele Better Auth (users, session, account, verification) mają kolumny camelCase,
-- bo tak je mapuje Better Auth. Tabele aplikacji używają snake_case.

CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  emailVerified INTEGER NOT NULL DEFAULT 0,
  image TEXT,
  createdAt DATE NOT NULL,
  updatedAt DATE NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
  referralCode TEXT UNIQUE,
  referredByUserId TEXT REFERENCES users(id) ON DELETE SET NULL,
  referredAt DATE,
  marketingConsent INTEGER NOT NULL DEFAULT 0,
  termsVersionAccepted TEXT,
  lastLoginAt DATE
);

CREATE TABLE session (
  id TEXT PRIMARY KEY NOT NULL,
  expiresAt DATE NOT NULL,
  token TEXT NOT NULL UNIQUE,
  createdAt DATE NOT NULL,
  updatedAt DATE NOT NULL,
  ipAddress TEXT,
  userAgent TEXT,
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX session_userId_idx ON session(userId);

CREATE TABLE account (
  id TEXT PRIMARY KEY NOT NULL,
  accountId TEXT NOT NULL,
  providerId TEXT NOT NULL,
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  accessToken TEXT,
  refreshToken TEXT,
  idToken TEXT,
  accessTokenExpiresAt DATE,
  refreshTokenExpiresAt DATE,
  scope TEXT,
  password TEXT,
  createdAt DATE NOT NULL,
  updatedAt DATE NOT NULL
);
CREATE INDEX account_userId_idx ON account(userId);

CREATE TABLE verification (
  id TEXT PRIMARY KEY NOT NULL,
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expiresAt DATE NOT NULL,
  createdAt DATE NOT NULL,
  updatedAt DATE NOT NULL
);
CREATE INDEX verification_identifier_idx ON verification(identifier);

-- Aplikacja

CREATE TABLE purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stripe_session_id TEXT NOT NULL UNIQUE,
  stripe_payment_intent TEXT,
  product_type TEXT NOT NULL,
  amount_pln INTEGER NOT NULL, -- w groszach
  status TEXT NOT NULL CHECK (status IN ('paid', 'refunded')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX purchases_user_idx ON purchases(user_id);
CREATE INDEX purchases_pi_idx ON purchases(stripe_payment_intent);

CREATE TABLE entitlements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  podcast_id TEXT NOT NULL, -- _id dokumentu podcast w Sanity
  source TEXT NOT NULL CHECK (source IN ('purchase', 'gift', 'demo')),
  purchase_id INTEGER REFERENCES purchases(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE (user_id, podcast_id)
);

CREATE TABLE lesson_balance (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lessons_total INTEGER NOT NULL DEFAULT 0,
  lessons_used INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  CHECK (lessons_used <= lessons_total)
);

CREATE TABLE exercises (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  podcast_id TEXT NOT NULL,
  "order" INTEGER NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('gap', 'choice', 'open')),
  prompt TEXT NOT NULL,
  options TEXT, -- JSON dla type = 'choice'
  answer TEXT NOT NULL,
  explanation TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX exercises_podcast_idx ON exercises(podcast_id, "order");

CREATE TABLE exercise_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exercise_id INTEGER NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  answer TEXT NOT NULL,
  correct INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX exercise_attempts_user_idx ON exercise_attempts(user_id, exercise_id);

CREATE TABLE playback_progress (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  podcast_id TEXT NOT NULL,
  position_sec REAL NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (user_id, podcast_id)
);

CREATE TABLE referral_rewards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ambassador_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  referee_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE, -- jedna nagroda na poleconego
  code TEXT NOT NULL UNIQUE,
  purchase_id INTEGER REFERENCES purchases(id) ON DELETE SET NULL,
  expires_at INTEGER NOT NULL,
  redeemed_at INTEGER,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  name TEXT,
  goal TEXT,
  industry TEXT,
  level TEXT,
  podcasts_count INTEGER,
  lessons_count INTEGER,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  offer_amount_pln INTEGER,
  offer_url TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE stripe_events (
  event_id TEXT PRIMARY KEY NOT NULL,
  type TEXT NOT NULL,
  received_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- Tylko do testu technicznego Etapu 0
CREATE TABLE healthcheck (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  note TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
