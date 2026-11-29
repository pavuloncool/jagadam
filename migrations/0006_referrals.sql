-- Flow 4: polecenia. Tabela referral_rewards i pola users są od 0001; tu tylko indeksy pod zapytania.
CREATE INDEX IF NOT EXISTS referral_rewards_ambassador_idx ON referral_rewards(ambassador_id);
CREATE INDEX IF NOT EXISTS referral_rewards_purchase_idx ON referral_rewards(purchase_id);
CREATE INDEX IF NOT EXISTS users_referred_by_idx ON users(referredByUserId);
