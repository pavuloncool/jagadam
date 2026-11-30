# Jagadam

Next.js (App Router) na Cloudflare Workers przez [vinext](https://github.com/cloudflare/vinext). Zasady projektu: `CLAUDE.md`.

## Lokalnie

```bash
npm install
cp .dev.vars.example .dev.vars   # i wpisz BETTER_AUTH_SECRET (openssl rand -base64 32)
npm run db:migrate:local
npm run dev                      # http://localhost:3000
```

- `/` – strona główna z podcastem demo (bez konta)
- `/rejestracja`, `/logowanie`, `/konto` – Flow 1
- `/regulamin`, `/polityka-prywatnosci` – aktualna wersja `legalDoc` z Sanity
- Sanity Studio: https://jagadam.sanity.studio (wdrożenie: `npm run studio:deploy`, lokalnie: `npm run studio:dev` → http://localhost:3333)
- `/admin` – panel admina (rola `admin`): podcasty, upload audio do R2, ćwiczenia (D1), użytkownicy, saldo lekcji, prezenty
- `/api/auth/*` – Better Auth (Turnstile na rejestracji, potwierdzenie e-maila przez Resend)
- `/api/audio/[podcastId]` – sprawdza dostęp i zwraca podpisany URL (10 min) do `/api/audio/stream`

Lokalnie Turnstile używa publicznych kluczy testowych, a bez `RESEND_API_KEY` e-maile (z linkiem potwierdzającym) trafiają do logu serwera.

## Deploy

```bash
npx wrangler d1 create jagadam-db         # raz; wpisz database_id do wrangler.jsonc
npx wrangler r2 bucket create jagadam-audio
npm run db:migrate:remote
npx wrangler secret put BETTER_AUTH_SECRET
npm run build && npm run deploy
```

## Uwagi

- Dokumenty Sanity z kropką w `_id` są w publicznym datasecie niewidoczne dla anonimowych zapytań. Używaj ID z myślnikami.
- Studio nie jest częścią Workera (limit 3 MB na darmowym planie): hostuje je Sanity. Pakiety `sanity` i pluginy są w devDependencies.
- Audio: R2 nie ma presigned URL przez binding, więc podpisujemy własne linki (HMAC z kluczem wyprowadzonym z `BETTER_AUTH_SECRET`) i strumieniujemy z R2 z obsługą Range. Nie są potrzebne klucze S3 do R2.
- Upload audio: panel admina (`/admin/podcasty/<id>`), limit 95 MB na plik. Wymaga sekretu `SANITY_API_WRITE_TOKEN` (token Editor) do zapisania `audioKey` w Sanity.
- Zapytania do Sanity mają `cache: "no-store"`, bo pamięć fetch vinext potrafi trzymać odpowiedzi bez końca; teksty interfejsu są cache'owane w pamięci Workera przez 60 s.
- Nadanie roli admin: `npx wrangler d1 execute jagadam-db --remote --command "UPDATE users SET role='admin' WHERE email='…'"`.
- Worker ma własny punkt wejścia `worker/index.ts` (handler vinext + `scheduled`). Crony z `wrangler.jsonc`: eksport D1 → R2 `jagadam-backups/d1/RRRR-MM-DD.sql` w poniedziałki 03:00 UTC (`lib/backup.ts`, kopie 12 tygodni) i codzienne usuwanie kont bez logowania od 12 miesięcy (`lib/retention.ts`). Lokalnie: `curl "localhost:3000/cdn-cgi/handler/scheduled?cron=0+3+*+*+1"`.
- Cloudflare Web Analytics: token beacona w `CF_ANALYTICS_TOKEN` (`wrangler.jsonc`); pusty = bez skryptu.
- Instrukcja użytkownika i scenariusz testu MVP: `docs/INSTRUKCJA.md`.
