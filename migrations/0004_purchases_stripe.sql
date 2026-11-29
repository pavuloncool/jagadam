-- Flow 2: zakupy przez Stripe.

-- Klient Stripe przypięty do konta (potrzebny do Customer Portal).
ALTER TABLE users ADD COLUMN stripeCustomerId TEXT;
CREATE UNIQUE INDEX users_stripe_customer_idx ON users(stripeCustomerId);

-- Co dokładnie nadał zakup: potrzebne do cofnięcia przy zwrocie.
ALTER TABLE purchases ADD COLUMN podcast_id TEXT;
ALTER TABLE purchases ADD COLUMN lessons_granted INTEGER NOT NULL DEFAULT 0;
-- Zgoda na natychmiastowy dostęp i utratę prawa odstąpienia (moment kliknięcia przed płatnością).
ALTER TABLE purchases ADD COLUMN digital_consent_at INTEGER;
ALTER TABLE purchases ADD COLUMN refunded_at INTEGER;

CREATE INDEX entitlements_purchase_idx ON entitlements(purchase_id);
