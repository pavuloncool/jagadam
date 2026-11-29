-- Flow 1: osobno wersja regulaminu i polityki prywatności oraz moment akceptacji.
ALTER TABLE users ADD COLUMN privacyVersionAccepted TEXT;
ALTER TABLE users ADD COLUMN legalAcceptedAt DATE;
