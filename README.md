# Jagadam

Next.js (App Router) na Cloudflare Workers przez [vinext](https://github.com/cloudflare/vinext). Zasady projektu: `CLAUDE.md`.

## Lokalnie

```bash
npm install
cp .dev.vars.example .dev.vars   # i wpisz BETTER_AUTH_SECRET (openssl rand -base64 32)
npm run db:migrate:local
npm run dev                      # http://localhost:3000
```

- `/` – teksty z Sanity (`uiString`: `home.title`, `home.intro`)
- `/studio` – Sanity Studio
- `/api/health/d1`, `/api/health/r2` – test techniczny Etapu 0 (POST zapisuje, GET odczytuje)
- `/api/auth/*` – Better Auth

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
- Studio renderuje się tylko w przeglądarce (jego zależności nie działają w SSR na workerd).
