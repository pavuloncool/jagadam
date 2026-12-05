# Jagadam — instrukcja dla Claude Code

Platforma do nauki angielskiego dla dorosłych (poziom pre-intermediate+). Dwa problemy, które rozwiązuje: „nie rozumiem, co mówią” (podcasty z ćwiczeniami) i „nie umiem mówić” (lekcje 1:1 z lektorem).
Właściciel i jedyny lektor na start: Paweł Kuligowski. Domena: **jagadam.online**. Repo: github.com/pavuloncool/jagadam, lokalnie w `/Users/pa/projects/jagadam`.

Budujemy **prototyp: pięć flowów, jeden po drugim**. Kolejny flow zaczynamy dopiero, gdy poprzedni przechodzi swój scenariusz testowy.

---

## 1. Zasady nadrzędne (obowiązują w każdym zadaniu)

1. **Minimalny UI.** Wygląd jak okno czatu AI: czysty HTML, jeden mały plik CSS, systemowy font z obsługą cyrylicy. Bez bibliotek komponentów, bez GSAP, bez animacji, bez ikon. Kryterium odbioru to scenariusz testowy, nie wygląd.
2. **Cały tekst widoczny dla użytkownika jest w Sanity, nie w kodzie.** Dotyczy etykiet interfejsu, przycisków, e-maili, komunikatów błędów, regulaminu i polityki prywatności (z wersjonowaniem) oraz opisów i spisów treści podcastów. W kodzie są tylko klucze. Teksty interfejsu leżą w Studio w dokumentach „Teksty stron”: **jeden dokument na URL i język** (`_id` = `copyAccount-pl`, `copyAccount-uk`, `copyAccount-en`; myślnik, bo `_id` z kropką jest w Sanity prywatny; ukryte pole `language`; pola to płaskie stringi, brak tekstu w uk/en = tekst polski), zakładki = sekcje strony; teksty używane pod kilkoma URL-ami są w „Elementy wspólne”, panel admina to jeden dokument z zakładką na URL, a `/admin/kalendarz` ma osobny dokument („Panel admina: kalendarz”), bo Sanity ma limit 1000 atrybutów na dokument. Treści nowych tekstów: `scripts/copy-00xx.json`, zamiana na łatki Sanity (dokument `copyX-pl`, pole = string): `node scripts/copy-apply.mjs` (wgranie przez Sanity MCP; najpierw `npm run studio:deploy`). Definicja: `sanity/copyFields.ts`. Nowy tekst = pole w `copyFields.ts` (klucz, opis dla redaktora) + treść w Studio; `node scripts/copy-check.ts` sprawdza, czy każdy klucz z kodu ma pole. Nowa strona (landing, „O mnie”, kontakt) = nowy dokument w `COPY_DOCS`. **Limit atrybutów Sanity (2000 na planie Free):** teksty UI przechowujemy jako płaskie stringi w dokumencie per język. Nie używamy pól obiektowych per język (`localeText`/`localeString`) w dokumentach o dużej liczbie pól. Po każdej zmianie schematu sprawdzamy `fields.count.value` z `/v1/data/stats/<dataset>` (`npm run sanity:stats`) i raportujemy je. **Jedyny wyjątek:** płatne ćwiczenia i odpowiedzi trzymamy w D1, bo dataset Sanity na darmowym planie jest publiczny. **Wyjątek dla narzędzi deweloperskich** (decyzja 4.12.2026): narzędzia dla właściciela, które nie są częścią produktu i nigdy nie trafiają do kursanta (np. nakładka audytowa `tools/audit-overlay/`), mają etykiety w swoim kodzie (słownik PL, neutralny płciowo); nie dodają pól w Sanity.
3. **Język:** najpierw tylko polski. Ukraiński dodajemy po przejściu wszystkich pięciu flowów. Struktura treści w Sanity od początku musi to przewidywać: pole `locale` lub pola `pl`/`uk`.
4. **Sekrety** trzymamy tylko w Cloudflare (`wrangler secret put`) i w lokalnym `.dev.vars` (dodanym do `.gitignore`). Nigdy w repo ani w logach.
5. **Webhooki Stripe muszą być idempotentne**: zapisujemy `event.id` w D1 i ignorujemy duplikaty.
6. **Bez Google:** żadnego Analytics ani reCAPTCHA. Analityka to Cloudflare Web Analytics, ochrona formularzy to Cloudflare Turnstile.
7. Po każdym flow: krótki raport, co zostało zrobione i jak to przetestować. Bez opisywania kroków pośrednich.

---

## 2. Stos i zasoby

| Warstwa | Wybór | Uwagi |
|---|---|---|
| Framework | Next.js (React, App Router) | |
| Hosting | Cloudflare Workers przez **vinext** | **Etap 0:** test techniczny vinext (strona, route API, D1, R2, Better Auth). Jeśli test nie przejdzie, przechodzimy na OpenNext. Vercel Hobby odpada, bo zakazuje użytku komercyjnego. |
| Baza | Cloudflare D1 | Time Travel daje 7 dni przywracania. Dodatkowo cotygodniowy eksport (cron Workera → R2). |
| Auth | Better Auth (adapter D1) | Logowanie e-mail + hasło z potwierdzeniem adresu albo magic link. Limit 2 aktywnych sesji na konto. |
| Treści | Sanity, projekt `3awqtn6e`, dataset `production` (publiczny) | CORS: `http://localhost:3000` i `https://jagadam.online`. Studio hostowane: https://jagadam.sanity.studio (`npm run studio:deploy`). Presentation Tool („Podgląd”, `sanity/presentation.ts`) według instrukcji Sanity „Visual Editing with Next.js App Router”, na gotowych funkcjach **`next-sanity`** (`defineEnableDraftMode`, `VisualEditing`, `useIsPresentationTool`; działa na vinext, sprawdzone): `/api/draft-mode/enable` sprawdza sekret tokenem `SANITY_API_READ_TOKEN` (Viewer) i włącza draft mode; wtedy „Teksty stron” idą ze szkiców ze stega (wariant instrukcji bez Live Content API, własny cache tekstów zostaje). Nie piszemy własnych zamienników tego, co daje `next-sanity`. Podgląd obejmuje tylko teksty stron, nie podcasty ani produkty. |
| Audio | Cloudflare R2 (prywatny bucket) | Tylko streaming, bez przycisku pobierania. |
| Płatności | Stripe, sandbox „Jagadam sandbox” | Checkout + Customer Portal. Metody (z ustawień konta Stripe, nie z kodu): BLIK, Przelewy24, karty, Apple Pay, Google Pay, **Klarna** (zostaje włączona). Waluta PLN. |
| E-mail wychodzący | Resend, domena `mail.jagadam.online` (zweryfikowana, region eu-west-1) | Śledzenie otwarć i kliknięć wyłączone. Nadawca: `Jagadam <kontakt@jagadam.online>` (`EMAIL_FROM` w `wrangler.jsonc`; domeny `jagadam.online` i `mail.jagadam.online` zweryfikowane w Resend). |
| E-mail przychodzący | Cloudflare Email Routing | `admin@` i `kontakt@jagadam.online` → skrzynka właściciela. Powiadomienia systemu: sprawy kursantów (zakup, prośba o termin, kod za polecenie) → `kontakt@` (`CONTACT_EMAIL`), techniczne (zakup do weryfikacji) → `admin@` (`ADMIN_EMAIL`). Odpowiedzi z Gmaila wychodzą jako ten sam adres (Gmail „Wyślij jako” przez SMTP Resend). |
| Player | wavesurfer.js + plugin Regions | |

Konto Cloudflare: `e04339101b73d58784823be776676566`.

Sekrety (wpisuje właściciel, nie Claude): `RESEND_API_KEY` (tylko wysyłka), `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `SANITY_API_READ_TOKEN`, `SANITY_API_WRITE_TOKEN` (tylko dla panelu admina), `BETTER_AUTH_SECRET`, `TURNSTILE_SECRET_KEY`.

---

## 3. Produkty i ceny (decyzje właściciela 30.11.2026)

| Produkt | Cena | Co daje |
|---|---|---|
| Podcast z biblioteki | 49 zł | Dostęp do jednego podcastu z ćwiczeniami |
| Koszyk podcastów | n × 49 zł × (1 − rabat(n)) | Kilka podcastów jednym zakupem; rabat(n) = 20% × (1 − e^(−(n−1)/3)) (2 szt. 92,44 zł, 4 szt. 171,22 zł, 8 szt. 321,20 zł; nigdy ponad 20%). Parametry `CART_DISCOUNT_MAX`, `CART_DISCOUNT_K` w `wrangler.jsonc`. |
| Podcast + lekcja | 129 zł | Podcast + 1 lekcja 50'. To też „lekcja próbna” za pełną cenę. |
| Lekcja do podcastu | 80 zł | 1 lekcja 50' do podcastu, który kursant już ma (kupiony albo z prezentu, nie demo); bez limitu na podcast; termin przy zakupie, okno 4 tygodnie (decyzja 2.12.2026) |
| Pakiet 4 | 490 zł | 4 × (podcast + lekcja 50'): podcasty i terminy wybierane przy zakupie, lekcje w 4 tygodniach |
| Pakiet 8 | 940 zł | 8 × (podcast + lekcja 50'), lekcje w 8 tygodniach |
| „Podcasty i lekcje specjalnie dla Ciebie” | od 99 zł / podcast; od 199 zł / podcast z lekcją; albo oferta indywidualna | Zamówienie przez formularz (Flow 5) |
| Demo | 0 zł | Jeden darmowy podcast demo. Żadna pełna treść nie jest za darmo. |

**Lekcja = jedno spotkanie z lektorem, 50 minut** (spotkania 30' nie ma; `lesson_requests.meeting2_at` nieużywane). Nie ma lekcji bez podcastu: każda rezerwacja ma `lesson_requests.podcast_id`, a samodzielnego produktu „lekcja” nie ma (tylko „Lekcja do podcastu”). **Kontynuacji nie ma** (lekcja próbna za pełną cenę, potem lekcje na sztuki albo tańszy pakiet; bez odliczeń).

Ceny trzymamy w Stripe (Products/Prices, `scripts/stripe-setup.mjs`, `lookup_key`: `jagadam_podcast`, `jagadam_podcast_lesson_129`, `jagadam_lesson_package_490`, `jagadam_lesson_package8_940`, `jagadam_lesson_addon_80`; stare 149/549/400 zarchiwizowane); w kodzie tylko `price_id` w `wrangler.jsonc`. Koszyk i oferta: `price_data` liczone na serwerze. Opisy produktów w Sanity.

---

## 4. Model danych D1 (stan po migracji 0021)

- `users`: tabele Better Auth + `role`, `referralCode`, `referredByUserId`, `referredAt`, `marketingConsent`, wersje dokumentów, `lastLoginAt`, `level` / `levelDeclaredAt` / `levelVerifiedAt`, `signupIp` / `signupIpAt` (tylko do oceny polecenia samego siebie, kasowane po 60 dniach).
- `purchases`: `stripe_session_id`, `stripe_payment_intent`, `product_type` (`podcast`, `podcast_lesson`, `lesson_addon`, `lesson_package`, `lesson_package8`, `podcast_cart`, `custom_offer`), `amount_pln`, `status` (`paid` | `refunded` | `needs_review`), `lessons_granted`, `refunded_amount`, `dispute_status`, `consent_kind`, `card_fingerprint`, `referral_credit_id`, `offer_id`.
- `purchase_refunds`: każdy refund Stripe raz (`refund_id`, `kind`: withdrawal / fault / full / manual, kwota, zabrane lekcje).
- `checkout_drafts`: szkic zakupu przed Stripe (podcasty, liczba lekcji, kwota i wartość katalogowa koszyka); metadane Checkout niosą tylko `draft_id`.
- `entitlements`: `user_id`, `podcast_id` (= `_id` w Sanity), `source` (`purchase` | `gift` | `demo`), `purchase_id`.
- `lesson_events` (migracja 0022): zdarzenia rezerwacji z autorem i czasem (`rescheduled`, `cancelled_student`, `forfeited_late_cancel`, `forfeited_no_show`, `done`, `tutor_cancelled`, `conflict_cancelled`, `restored`, `refund`, `claim_*`); `lib/lessonEvents.ts` (`recordEvent`, `listEvents`); pierwsze zdarzenie „umówiona” to `lesson_requests.created_at`. `lesson_ledger.booking_id` wiąże wpis salda z rezerwacją (stare wpisy bez powiązania, nie zgadujemy).
- `lesson_balance` + `lesson_ledger` (historia: purchase, refund, gift, used, forfeited, expired, opening, restored, extended) + `lesson_grants` (transze z datą końca okna; suma `qty − expired` = `lessons_total`; `scripts/check-lessons.sql` sprawdza spójność).
- `lesson_requests` = rezerwacje: `held` (trzymane na czas płatności) → `scheduled` (od Etapu 11 bez akceptacji; `pending` nieużywany) → `done` (rozliczona, `settled_at`) / `forfeited` / `cancelled` (`cancel_reason`: student, refund, restored…) albo `tutor_cancelled` (odwołana przez lektora: lekcja w saldzie, kursant wybiera nowy termin albo zwrot; `tutor_cancelled_at`, `refund_attempts`, `refund_alerted_at`); `start_ts` (UTC), `day` i `meeting1_at` (czas Warszawy), `purchase_id`, `draft_id`, `podcast_id` (podcast lekcji, migracja 0018; NULL tylko w starych wierszach), `reschedule_*`; unikalny indeks na początku aktywnej rezerwacji.
- `schedule_settings`, `schedule_rules` (godziny pracy), `schedule_exceptions` (urlop); `batch_guard` (wycofanie batcha D1).
- `claims` (zgłoszenia: lesson / complaint / goodwill / refund, `due_at` = 14 dni); `refund_credits` (kody `ZWROT-…` za część zwrotu opłaconą kodem); `purchases.booking_consent_at`, `extended_at`, `discount_amount`.
- `cart_items`; `referral_credits` (kod 100 zł: held / issuing / issued / none); `referral_rewards` pusta (stare nagrody, zostaje przez klucze obce).
- `exercises`, `exercise_attempts`, `playback_progress`, `leads` (`kind`: `offer` z Flow 5 albo `level` = zgłoszenie ustalenia poziomu, migracja 0020), `offers`, `podcast_sale`, `podcast_numbers`, `stripe_events` (idempotencja).

**Retencja:** konto bez logowania przez 12 miesięcy jest usuwane (cron). Leady zostają.

---

## 5. Ochrona treści

- Dostęp jest przypięty do konta, nie do linku. Route `/api/audio/[podcastId]` sprawdza sesję i `entitlements`, a potem zwraca **krótkotrwały podpisany URL R2** (np. 10 min).
- Brak przycisku pobierania; `controlsList="nodownload"` tam, gdzie ma to zastosowanie.
- Najwyżej 2 jednoczesne sesje na konto; logowanie trzecim urządzeniem wylogowuje najstarsze.
- Ćwiczenia i odpowiedzi serwujemy z D1 dopiero po sprawdzeniu dostępu. Odpowiedzi nie trafiają do klienta przed wysłaniem rozwiązania.

---

## 6. Player (Flow 3)

- wavesurfer.js + Regions: zapętlanie fragmentu, prędkość 0,75× / 1×, tryb shadowing (zapętlony fragment z pauzą na powtórzenie).
- Spis treści z Sanity (`chapters: [{title, startSec}]`); kliknięcie w pozycję przewija player.
- Pozycja zapisywana do `playback_progress` przy każdej pauzie i przy zamknięciu karty (`sendBeacon`).

---

## 7. Zasady poleceń (Flow 4, decyzja właściciela 30.11.2026)

Hasło: **„Poleć znajomego. Gdy wyda u nas 300 zł, dostajesz 100 zł na kolejne zakupy.”**
1. Zakładka konta **„Poleć”**: link `https://jagadam.online/?kod=JULIA100`, Web Share API + kopiuj, lista kodów 100 zł.
2. Wejście przez link zapisuje kod w cookie (30 dni). Przy rejestracji kod zostaje przypięty do konta (`referredByUserId`, `referredAt`).
3. Warunek: polecony w ciągu **30 dni od `referredAt`** zapłaci łącznie **≥ 300 zł** (`REFERRAL_SPEND_THRESHOLD`) za cokolwiek, także ofertę indywidualną, liczone z kwot faktycznie zapłaconych po zwrotach.
4. Nagroda: **kod promocyjny Stripe na 100 zł** (`REFERRAL_CREDIT`; kupon `amount_off` + promotion code, `max_redemptions = 1`, przypisany do klienta Stripe ambasadora, ważny 3 miesiące, np. `JULIA-7K2Q`). Wydaje go **cron codziennie po upływie 30 dni** od `referredAt` (do tego czasu rozliczają się zwroty, więc kodu nie cofamy) + e-mail `referral.credit`.
5. Użycie: checkbox „Użyj kodu za polecenie” na stronie zakupu / koszyka / oferty; serwer sprawdza właściciela i ważność, sesja dostaje `discounts` (dlatego rabat koszyka jest w cenie, nie kuponem). Zakup za 0 zł (`no_payment_required`) webhook nadaje jak `paid`. Niewykorzystana reszta kodu przepada.
6. Jeden polecony = najwyżej jeden kod; liczba poleconych bez limitu. Polecenie samego siebie unieważnia kod (regulamin): `/admin/polecenia` pokazuje sygnały (ta sama karta — `card_fingerprint`, ten sam IP przy rejestracji, podobne imię) i przycisk **Wstrzymaj kod** (bez automatycznego blokowania).

---

## 8. Kolejność prac i scenariusze testowe

> **URGENT: audyt redundancji UI zaraz po zakończeniu testów (zgłoszone 4.12.2026 przy teście 6a).** Interfejs urósł do tego stopnia, że właściciel z trudem go rozumie: te same informacje powtarzają się w kilku miejscach (np. saldo lekcji w kilku formach, historia i „Nadchodzące” w koncie i w karcie kursanta, długie dopiski pod listami), a ekran jest zawalony szczegółami. Przed jakąkolwiek nową funkcją, językiem ukraińskim czy newsletterem: przejść ekran po ekranie („Moje konto”, katalog, zakup, karta kursanta w panelu, Kalendarz, Zgłoszenia), spisać, co się powtarza lub nic nie wnosi, i zaproponować właścicielowi wersję uproszczoną (co zostaje, co znika, co przenosimy do podglądu na żądanie). Zgodnie z zasadą nr 1 (minimalny UI) bez nowych elementów; usuwamy i łączymy. Nic nie usuwamy bez zgody właściciela.

Osoby testowe: **Admin** (Paweł), **Julia** (obecna uczennica, ambasadorka), **Magda** (polecona przez Julię), **Prospekt** (osoba z zewnątrz, Flow 5). Karty testowe Stripe; BLIK testowy kod `123456`.

### Etap 0: szkielet
Repo, vinext na Workers, D1, R2, Better Auth, klient Sanity, schematy Sanity `uiString`, `emailTemplate`, `legalDoc` (z wersjami), `podcast` (tytuł, poziom, temat, opis, `chapters`, `audioKey`, `isDemo`).
**Test:** deploy na `*.workers.dev`; strona główna pobiera tekst z Sanity; route zapisuje i odczytuje rekord w D1.

### Flow 1: rejestracja i demo
Prospekt wchodzi na stronę główną → słucha podcastu demo bez konta → zakłada konto (Turnstile; akceptacja regulaminu i polityki prywatności; osobny, niezaznaczony checkbox zgody marketingowej) → potwierdza e-mail (Resend) → loguje się → widzi „Moje konto” z demo.
**Test:** e-mail dochodzi; wersja zaakceptowanego regulaminu jest zapisana; nieuwierzytelniony `/api/audio/<płatny>` zwraca 401.

### Panel admina: treści (przed Flow 2)
`/admin` (rola `admin`): lista podcastów z Sanity, upload audio do R2 (przypisuje `audioKey`), **edytor ćwiczeń** (CRUD w D1, kolejność, podgląd), lista użytkowników z saldem lekcji, ręczne nadanie podcastu lub lekcji jako prezentu (`source=gift`).
**Test:** admin dodaje podcast z trzema ćwiczeniami; Julia go nie widzi, dopóki nie kupi lub nie dostanie prezentu.
**Sprzedaż podcastu (zrealizowane):** nowy podcast jest „w przygotowaniu”; do sprzedaży wystawia go admin przyciskiem w `/admin/podcasty/[id]` (tabela `podcast_sale`, migracja 0010), tylko z nagraniem i co najmniej jednym ćwiczeniem. Jedna reguła w `lib/sale.ts` dla katalogu, `/zakup`, `/api/checkout`, wyborów z pakietu i ofert indywidualnych (do oferty: wystawione albo na zamówienie z nagraniem). Webhook i prezent admina nie sprawdzają wystawienia.
**Numer podcastu (zrealizowane):** ludziom pokazujemy krótki numer `P-007` zamiast `_id` z Sanity (tabela `podcast_numbers`, migracja 0011, `lib/podcastNumber.ts`; nadawany raz, przy pierwszym wyświetleniu). Widoczny w panelu (lista, karta podcastu, karta użytkownika), w „Podsumowaniu zamówienia”, na „Moje konto”, w e-mailu z potwierdzeniem i w opisie płatności w Stripe. `_id` zostaje kluczem w systemie i w adresach.

### Flow 2: zakup
Kursant wybiera produkt → (pakiet: podcasty) → terminy lekcji → zgoda → Stripe Checkout (PLN, BLIK/P24/karta/Klarna) → webhook `checkout.session.completed` / `async_payment_succeeded` nadaje `entitlements`, saldo i zamienia trzymane terminy w rezerwacje czekające na akceptację → e-mail z potwierdzeniem (z treścią zgody i terminami) → Customer Portal dostępny z konta.
**Test:** podwójne wysłanie tego samego eventu nie dubluje dostępu; `charge.refunded` cofa dostęp lub saldo; ponowne wejście na stronę sukcesu niczego nie nadaje (nadaje tylko webhook).

**Decyzje wdrożeniowe Flow 2 (stan po Etapach 7–9):**
- Nadaje wyłącznie webhook (`lib/purchases.ts`, `fulfillCheckout`); idempotencja przez `stripe_events` i unikalny `stripe_session_id`.
- Podcasty pakietu wybiera się **przy zakupie** (wybory po zakupie i `podcast_picks` usunięte, migracja 0015). Pakiet tylko przy dość podcastach z poziomu kursanta (`packageAvailability`); wybierać wolno z każdego poziomu. „Podcast + lekcja” nie przejdzie dla posiadanego podcastu.
- **Zgoda przy zakupie** (`purchase.consent.podcast` / `purchase.consent.lessons`): podcast = dostarczenie treści cyfrowej przed upływem 14 dni i utrata prawa odstąpienia (art. 38 ust. 1 pkt 13); produkty z lekcjami dodatkowo żądanie rozpoczęcia usługi przed upływem terminu, prawo odstąpienia od lekcji wygasa po pełnym wykonaniu, przy odstąpieniu płaci się za część wykonaną (art. 21 ust. 2, 35, 38 ust. 1 pkt 1). Treść zgody i data idą w e-mailu `purchase.confirmation` (trwały nośnik); `purchases.consent_kind`.
- **Zwroty** (`lib/refunds.ts`): „Odstąpienie (14 dni)” tylko za nieodbyte lekcje, kwota = zapłacone × (nieodbyte × wartość lekcji) ÷ wartość katalogowa zakupu (wartość lekcji = cena „Podcast + lekcja” − cena podcastu = 80 zł; pakiet 4: 490 × 320/516 = 303,88 zł; pakiet 8: 582,95 zł; koszyk: wartość sprzed rabatu); lekcja przepadła liczy się jak odbyta. „Zwrot z mojej winy”: kwota od admina (limit na serwerze), lekcje zabrać albo zostawić. Najpierw Stripe (Idempotency-Key, metadane refundu), potem D1; `charge.refunded` dokańcza brakujący zapis. Pełny zwrot w Dashboardzie albo przegrany spór cofa cały zakup. Oferty indywidualne: tylko „z mojej winy”. **Odstąpienie robi sam kursant** (decyzja 2.12.2026): link „Odstąp od umowy” w wierszu akcji karty podcastu („Moje konto” i „Twoje podcasty” w katalogu; zakup bez podcastu: sekcja „Lekcje”) → `/konto/odstapienie/[purchaseId]?podcast=<id>`: krok 1 wybór nieodbytych lekcji zakupu (zaznaczona lekcja do klikniętego podcastu; rezerwacje + lekcje bez terminu), krok 2 podsumowanie z kwotą za wybrane lekcje i checkbox → `refundPurchase(..., {kind: "withdrawal", by: "student", pick})`; anuluje tylko wybrane rezerwacje (metadane refundu `bookings`), reszta pakietu zostaje; e-mail `refund.withdrawal` z datą i godziną odstąpienia + `admin.withdrawal` do `kontakt@`. Admin może to samo w panelu.
- **Spory:** `charge.dispute.created` → znacznik + e-mail `admin.dispute`; `charge.dispute.closed` z `lost` cofa zakup; zakup ze sporem nie ma przycisków zwrotu.

### Flow 3: słuchanie z ćwiczeniami
Julia otwiera kupiony podcast → player (rozdz. 6) → ćwiczenia pod playerem → wysyła odpowiedzi → widzi wynik i wyjaśnienia → wraca później i player startuje od zapisanej pozycji.
**Test:** podpisany URL wygasa; trzecie urządzenie wylogowuje pierwsze; odpowiedzi nie są widoczne w źródle strony przed wysłaniem.

### Flow 4: polecenia
Według rozdz. 7. Julia udostępnia link → Magda się rejestruje → w 30 dni płaci łącznie ≥ 300 zł → po 30 dniach Julia dostaje e-mail z kodem 100 zł → używa go raz przy zakupie.
**Test:** 300 zł w 30 dni → kod po 30 dniach; 299 zł → brak; zwrot obniżający sumę poniżej 300 → brak; kod jednorazowy i tylko dla ambasadora.

### Flow 5: oferta indywidualna
Prospekt wypełnia formularz „Podcasty i lekcje specjalnie dla Ciebie” (cel, branża, poziom, liczba podcastów i lekcji; Turnstile) → zapis do `leads` → e-mail do `admin@` i potwierdzenie do prospekta (Resend) → admin w panelu tworzy ofertę z ceną → system wysyła prospektowi link do Stripe Checkout (jednorazowa cena lub Payment Link) → po zapłacie ten sam mechanizm co we Flow 2.
**Test:** pełna ścieżka od formularza do opłaconej oferty i nadanego dostępu.

**Decyzje wdrożeniowe Flow 5 (zrealizowane):**
- Formularz `/specjalnie-dla-ciebie` (bez konta; Turnstile weryfikowany w `/api/leads`; wymagana akceptacja polityki prywatności, wersja zapisana w `leads.privacy_version`; najwyżej 3 zapytania z adresu na dobę).
- Oferty w tabeli `offers` (migracja 0008): cena, lekcje, podcasty z biblioteki nadawane od razu, podcasty „do przygotowania” (admin przypisuje je do opłaconego zakupu, gdy są gotowe; zwrot je cofa). Nowa oferta anuluje poprzednią nieopłaconą. Panel: `/admin/zapytania`.
- Link `/oferta/<token>` (losowy token). Płatność wymaga konta: niezalogowany idzie do rejestracji/logowania z powrotem na ofertę. Oferta przypina się do konta, które pierwsze przeszło do płatności; opłacić można ją raz (unikalny indeks `purchases.offer_id`, druga płatność → `needs_review`).
- Checkout z `price_data` (kwota z oferty), `product_type = custom_offer`; nadaje ten sam webhook (`fulfillCheckout`), z wpisem w `lesson_ledger`. Oferta indywidualna liczy się do progu 300 zł za polecenie (rozdz. 7). Lekcje z oferty kursant rezerwuje sam w „Moje konto” w okresie ważności z oferty.
- Podcast na zamówienie: pole `isPrivate` w Sanity ukrywa go w katalogu i w sprzedaży.
- **Wycena i biblioteka (decyzja 4.12.2026):** wysłanie oferty z zapytania nie wymaga wyboru podcastów; podcasty z biblioteki ogólnej to zwinięty, opcjonalny dodatek (nadawane od razu). Podcasty na zamówienie powstają po umowie i płatności.
- **Okno lekcji z oferty z podcastami na zamówienie** startuje od przypisania pierwszego podcastu (migracja 0023, `offers.window_started_at`): do tego czasu transza `lesson_grants` ma datę końca = `WINDOW_PENDING` (`lib/validity.ts`), cron jej nie wygasza, rezerwacja najdalej 12 tygodni naprzód; `assignOfferPodcast` ustawia `now + validity_months`. Oferta bez podcastów na zamówienie: okno od zapłaty jak wcześniej.
- **Lekcje z zamówienia specjalnego osobno (decyzja 4.12.2026):** lekcja z oferty z podcastami na zamówienie jest tylko do podcastów z tego zamówienia i dopiero po ich dostarczeniu (`lib/lessonScope.ts`: `eligibleGrants`, `grantFits`; `bookFromPool` wybiera pasującą transzę, inaczej błąd `account.booking.errNoLesson`). Rezerwacja liczy się w transzy swojego zakupu (`allocateGrants`), więc ekran zgadza się z zapisem rezerwacji. „Moje konto” pokazuje wolne lekcje według źródła (zamówienie specjalne, prezent; zakupy z oknem w sekcji przedłużenia), bez zbiorczej listy dat.
- **Do zbudowania (zatwierdzone 4.12.2026, Etap C planu): organizacja klienta specjalnego.** E-mail klienta i pracowników (zatwierdza właściciel zamówienia albo osoba upoważniona umową) → własne konta, widok jak u kursanta, ale biblioteka tylko z podcastami na zamówienie tego klienta; wspólna pula lekcji organizacji (saldo zostaje na koncie właściciela, `lesson_requests.pool_user_id`); bez czasowego ograniczenia dostępu w pierwszej wersji. Minimalny początek B2B (rozdz. 9) w zakresie prototypu.

### Etap 6: porządki w koncie kursanta (po zaliczeniu Flow 5, przed językiem ukraińskim)
Zgłoszone przez właściciela przy teście Flow 5. Kursant, który opłacił ofertę indywidualną, z „Moje konto” → „Zobacz wszystkie podcasty i lekcje” trafia do zwykłego katalogu: pakiet za 549 zł, „Kup podcast”, „Podcast z lekcją”. Wygląda to tak, jakby po zapłacie musiał płacić znowu.
- „Moje konto” pokazuje to, co już opłacone: ofertę indywidualną (lekcje, podcasty na zamówienie „gotowe X z Y, dostaniesz e-mail”), pakiet i wybory podcastów.
- Link z konta i katalog nie mogą sugerować ponownego zakupu tego, co kursant już ma; oferty sprzedażowe dopiero jako wyraźnie osobna sekcja „Dokup”.
- Przy okazji: surowe kody błędów Better Auth (np. `INVALID_TOKEN`) na „Moje konto” zamieniamy na teksty z Sanity, tak jak na stronie oferty.
**Test:** Prospekt po opłaceniu oferty indywidualnej widzi na koncie, co kupił i co jest w przygotowaniu, i nigdzie nie jest prowadzony do płatności za to samo.

**Decyzje wdrożeniowe Etapu 6 (zrealizowane):**
- „Moje konto”: sekcja „Twoje zamówienia specjalnie dla Ciebie” (opłacone, niezwrócone oferty: lekcje, „gotowe X z Y” z listą gotowych podcastów na zamówienie); zawiadomienie o ofercie czekającej na płatność (`offers.status = 'sent'`, przypięta do konta albo wysłana na jego adres) z linkiem `/oferta/<token>`; odznaka „na zamówienie”. Link na dole: „Dokup podcasty lub lekcje” → `/podcasty#dokup`.
- Liczenie podcastów na zamówienie jest jedno (`DELIVERED_COUNT_SQL`, `listUserOffers` w `lib/offers.ts`): konto, panel `/admin/zapytania/[id]` i przypisywanie podcastu.
- Katalog: zalogowany z zakupami widzi najpierw „Twoje podcasty” (bez demo, także na zamówienie) **tylko z „Słuchaj”**, potem osobną sekcję „Dokup” (`#dokup`): pakiety 4 i 8, koszyk i wyłącznie nieposiadane podcasty. Niezalogowany i konto bez zakupów: katalog jak wcześniej.
- Umawianie lekcji bez kalendarza (migracja 0009, `lib/lessons.ts`; od Etapu 8 zastąpione kalendarzem, admin nadal może wpisać termin ręcznie w karcie kursanta): `lesson_requests` ma status `new` → `scheduled` (daty spotkań 50' i 30', czas lokalny Warszawy, drugie można dopisać później) → `done` albo `cancelled`. Admin umawia przy prośbie albo bez niej (`/admin/uzytkownicy/[id]#lekcje`); nie da się umówić więcej lekcji, niż zostało w saldzie. „Odbyta” zużywa lekcję z salda tak jak wcześniej. Kursant widzi umówione terminy; formularz „Umów lekcję” tylko gdy ma lekcję bez terminu i bez czekającej prośby. Pulpit `/admin`: prośby czekające, umówione lekcje, lekcje bez terminu.
- `?error=` / `?ok=` przechodzą przez `messageKey` (`lib/messages.ts`): tylko klucze z dozwolonych prefiksów; kody Better Auth (np. `INVALID_TOKEN`) → `auth.errVerifyLink`, reszta jest pomijana.


### Etap 7: poziom, okno na lekcje, zwroty, spory (zrealizowane 1.12.2026, migracje 0012–0014)
- **Poziom kursanta** (`users.level`, `lib/level.ts`): wymagany przy rejestracji, zmiana w „Moje konto” kasuje potwierdzenie; lektor potwierdza w karcie kursanta. Reklamacje „za trudne / za łatwe” tylko przy poziomie potwierdzonym (regulamin).
- **„Zgłoś się do nas”** (decyzja 2.12.2026): przy rejestracji ostatnia opcja poziomu (`LEVEL_UNKNOWN` w `lib/levelList.ts`) zakłada konto bez poziomu. W „Moje konto” kursant wysyła formularz „Ustalmy Twój poziom” (kontakt, polityka prywatności, niezaznaczona zgoda marketingowa) → `leads` z `kind = 'level'` (`lib/levelRequests.ts`, `/api/account/level-request`), e-maile `admin.levelRequest` (do `kontakt@`) i `level.requestConfirmation`. Po wysłaniu poziom ustawia tylko lektor (**Zapisz i potwierdź** zamyka zgłoszenie). **Każdy płatny zakup wymaga poziomu** (`hasLevel`: `/api/checkout`, `/api/cart/checkout`, `/api/offer/checkout` i ich strony); demo bez zmian.
- **Okno na lekcje** (`lib/validity.ts`): transze `lesson_grants` z datą końca okna: zakup 4 tygodnie (pakiet 8: 8), prezent admina 4 tygodnie od otrzymania, oferta: `offers.validity_months`. Rezerwacje (oczekujące i umówione) chronią lekcje; cron 03:30 UTC zdejmuje nieumówione z wygasłych transz (`expired` w historii).
- Zwroty i zgody: rozdz. 8, Flow 2.

### Etap 8: kalendarz i zakup z rezerwacją (zrealizowane 1.12.2026, migracja 0015)
Decyzje właściciela: własna logika (bez Cal.com i Google API); zajętość z prywatnego adresu iCal (`GOOGLE_CALENDAR_ICS_URL`, sekret, tylko odczyt, `ical.js`, cache 5 min; błąd = blokada rezerwacji); siatka 30 min, przerwa 40 min wokół lekcji i wydarzeń z Google (15:30 → następna 17:00), najwyżej 6 lekcji dziennie, wyprzedzenie 48 h — wszystko w panelu `/admin/kalendarz` razem z godzinami pracy i wyjątkami (urlop).
- **Zakup = wybór + rezerwacja + płatność** (`/zakup/[product]`, `lib/purchaseFlow.ts`): wszystkie lekcje rezerwowane przy zakupie w oknie 4 tygodni (pakiet 8: 8). Terminy trzymane 30 min (`held`, `hold_expires_at` = `expires_at` sesji Stripe); BLIK/P24 trzymane do wyniku płatności; `checkout.session.expired` / `async_payment_failed` i cron zwalniają. Bez podwójnej rezerwacji: warunek nakładania (z przerwą) i limit dzienny w SQL + unikalny indeks + strażnik batcha (`lib/calendar.ts`).
- **Akceptacja w 24 h** (`lib/bookings.ts`): opłacona rezerwacja czeka; e-mail do `kontakt@`; odrzucenie albo brak decyzji (cron co 10 min) = automatyczny pełny zwrot zakupu z winy lektora (z podcastami). Rezerwacja z puli (bez zakupu) przy odrzuceniu wraca do puli.
- **Moje konto:** terminy ze statusem; zmiana terminu ≥ 24 h przed, raz na lekcję, w oknie zakupu, za akceptacją (do decyzji stary termin; bez decyzji do starego terminu → zostaje stary); anulowanie ≥ 24 h → lekcja wraca do puli, < 24 h → przepada (`forfeited`); nieobecność (admin) → przepada; e-mail o przepadku 10 min po planowanym początku. Lekcje bez rezerwacji przy zakupie (prezent, oferta, zwolnione anulowaniem) kursant rezerwuje sam (`/konto/termin`).

### Etap 10: lekcja do podcastu i podcast przy rezerwacji (zrealizowane 2.12.2026, migracja 0018)
- **Lekcja do podcastu** (`lesson_addon`, `lib/products.ts` z `ownedPodcast: true`, cena `STRIPE_PRICE_LESSON_ADDON`): przycisk „Dokup lekcję” w „Twoje podcasty” i na „Moje konto” (bez demo) → `/zakup/lesson_addon?podcast=<id>` → termin → płatność. `chooseOwnedPodcast` (`lib/purchaseFlow.ts`) wymaga podcastu w `entitlements` z `source` purchase/gift, bez sprawdzania wystawienia. Webhook nie nadaje `entitlements` (podcast tylko w `purchases.podcast_id`), więc zwrot nie zabiera podcastu. Zwrot przy odstąpieniu = wartość lekcji (`catalogValue`).
- **Podcast przy każdej rezerwacji** (`lesson_requests.podcast_id`; `lib/ownedPodcasts.ts`: `listOwnedPodcasts`, `podcastLabels`, `bookingLines`): zakup jednego podcastu przypisuje go sam; pakiet: select przy każdym terminie na podsumowaniu (`pair_<start>`, `pairSlots`: każdy podcast dokładnie raz); rezerwacja z puli (`/konto/termin`) i ręczne umówienie admina: wymagany podcast z konta (bez podcastu poza demo rezerwacji z puli nie ma). Zmiana terminu zostawia podcast. Podcast widać w `/admin/kalendarz`, `/admin`, karcie kursanta, e-mailach do `kontakt@`, wydarzeniu Google i zaproszeniu `.ics`, na „Moje konto”.

### Etap 11: rezerwacje i zwroty (zrealizowane lokalnie 3.12.2026, migracja 0021; prompt `docs/PROMPT-CLAUDE-CODE-etap-11-rezerwacje-i-zwroty.md`)
Zastępuje akceptację w 24 h i zasadę 24 h z Etapu 8.
- **Bez akceptacji:** opłacona rezerwacja od razu `scheduled`. Po płatności świeży iCal (`verifyPurchaseBookings`): kolizja = odwołanie przez lektora (`conflict`); iCal niedostępny = termin zostaje + `admin.bookingUnverified`.
- **Zakup:** od 1 do N terminów (reszta do „Saldo lekcji”), checkbox potwierdzenia przy pakietach. Okno zakupu i prezentu 12 tygodni; oferta bez zmian.
- **Kursant:** zmiana terminu bez limitu i anulowanie najpóźniej 12 h przed (`CANCEL_NOTICE_SEC`); później = przepada. Przedłużenie okna zakupu o 2 tyg., raz na 12 tyg. (`lib/extension.ts`).
- **Rozliczenie:** cron 15 min po końcu lekcji (`settleBooking`, e-mail `booking.settled`); zgłoszenie „lekcja się nie odbyła” do 72 h (`/konto/zgloszenie/[id]`); uznane = lekcja wraca do salda.
- **Dlaczego „przepadła”, a nie „odbyta”** (decyzja 3.12.2026): finansowo `forfeited` = `done` (lekcja zużyta, bez automatycznego zwrotu, przy odstąpieniu liczy się jak odbyta), ale zostaje osobny status, bo (1) tylko `done` daje kursantowi 72 h na zgłoszenie „lekcja się nie odbyła”; nieobecność zapisana jako odbyta pozwalałaby je złożyć; (2) zostaje dowód przy reklamacji: wpis „Przepadła” i e-mail do kursanta od razu (`booking.forfeited`, `booking.noShow`: lektor czekał `LATE_GRACE_MIN`), na trwałym nośniku; (3) osobne e-maile i powiadomienia admina (anulowanie / przepadek) oraz osobne liczenie nieobecności. Przepada: anulowanie później niż 12 h przed początkiem (czyli < 12 h) i „Nieobecność kursanta” (admin, od początku lekcji, do rozliczenia cronem). Dobra wola: tylko ręcznie, „Przywróć lekcję” w karcie kursanta (działa dla odbytej i przepadłej jednakowo).
- **Lektor odwołuje** (`cancelByTutor`: przed lekcją, „lektor nieobecny”, konflikt iCal): kursant wybiera nowy termin (okno wstrzymane, `pauseWindow`) albo zwrot wartości jednej lekcji (`lib/tutorRefund.ts`; „Lekcja do podcastu” = cała kwota; część opłacona kodem wraca nowym kodem na 3 mies.; oferta/spór/do weryfikacji → zgłoszenie `refund`). Nieudany zwrot: cron ponawia, po 3 próbach e-mail na `admin@`. Prezent: tylko nowy termin.
- **Historia lekcji i zgłoszenie per lekcja** (4.12.2026): „Moje konto” i karta kursanta pokazują wszystkie zamknięte rezerwacje (`lib/lessonHistory.ts`, `app/_components/LessonHistory.tsx`: data i godzina, podcast, wynik, zdarzenia z autorem). Link `/konto/zgloszenie/<id>` (z e-maili `booking.settled`, `booking.forfeited`, `booking.noShow` i z historii) obsługuje lekcję odbytą („nie odbyła się”) i przepadłą („odbyła się, zapis błędny”): okno `REPORT_WINDOW_HOURS` od rozliczenia albo przepadku (`reportBase`), jedno zgłoszenie na rezerwację; uznanie = `restoreLesson`. E-maile o lekcjach zawierają `{podcast}`.
- **Zgłoszenia** (`lib/claims.ts`, `/admin/zgloszenia`): reklamacja, wniosek o zwrot z dobrej woli (do 28 dni od płatności), odpowiedź w 14 dni, alert 3 dni przed terminem. Admin: „Przywróć lekcję” w karcie kursanta.

### Etap 9: koszyk podcastów (zrealizowane 1.12.2026, migracja 0016)
`cart_items`, `/koszyk`, `lib/cart.ts`; „Do koszyka” obok „Kup podcast”. Cena liczona na serwerze (rozdz. 3), Checkout z `price_data` bez kuponu, `product_type = podcast_cart`; webhook nadaje wszystkie podcasty ze szkicu i czyści koszyk.

### Do zrobienia przez właściciela przed testem na workers.dev
Migracje 0013–0016 zdalnie (`--remote`, po potwierdzeniu), wdrożenie Workera, sekret `GOOGLE_CALENDAR_ICS_URL`, w Stripe Dashboard przy endpoincie webhooka zdarzenia `charge.dispute.created`, `charge.dispute.closed`, `checkout.session.expired`, `checkout.session.async_payment_failed`; godziny pracy w `/admin/kalendarz`; regulamin (rozdz. 10). Scenariusz: `docs/INSTRUKCJA.md`.

---

## 9. Poza zakresem prototypu
wielu lektorów i Stripe Connect (prowizja), język ukraiński, B2B i dofinansowania z BUR, faktury i KSeF, praca nad wyglądem.

**Po MVP (ważne): spójność danych Stripe z panelem admina** (zgłoszone 2.12.2026 przy teście 3.8).
- Problem: w D1 zwrot ma tylko `purchase_refunds.kind` (`full` / `manual` / `withdrawal` / `fault`). Z panelu nie da się odróżnić, kto i dlaczego zwrócił pieniądze: automatyczny pełny zwrot po braku akceptacji w 24 h (cron), odrzucenie rezerwacji przez lektora, przycisk w panelu czy ręczny refund w Stripe Dashboard. Spór, który przyszedł przed zakupem, był gubiony (naprawione w `syncCharge`, `lib/purchases.ts`).
- Do zbudowania: przy każdym zwrocie zapis źródła i powodu (np. `purchase_refunds.source`: `cron_approval` / `admin_reject` / `admin_panel` / `student` / `stripe_dashboard` / `dispute`) i metadane refundu w Stripe z tym samym źródłem; w karcie kursanta oś czasu zakupu z D1 i Stripe (płatność, zwroty z kwotą, źródłem i autorem, spory z terminem odpowiedzi, link do płatności w Dashboardzie); okresowe uzgadnianie (cron): płatności, zwroty i spory ze Stripe kontra `purchases` / `purchase_refunds`, rozbieżności → e-mail do `admin@` i lista w panelu.

**Do zrobienia: dokładna identyfikacja w „Historii salda” u admina** (zgłoszone 3.12.2026 przy teście 6.5).
- Problem: tabela w karcie kursanta ma tylko datę dnia, „Skąd” i „Zmianę” (np. dwa wiersze „Odbyta lekcja · odbyte: 1” z 3 grudnia). Przy reklamacji nie wiadomo, która lekcja, o której godzinie i do jakiego podcastu się odnosi.
- Do zbudowania: przy wpisach `lesson_ledger` związanych z rezerwacją (used, forfeited, restored, refund, tutor cancel) pokazać: numer rezerwacji (`lesson_requests.id`), termin lekcji (data i godzina, czas Warszawy), podcast (numer `P-007` i tytuł) oraz zakup (`purchase_id`). Dla wpisów bez rezerwacji (prezent, korekta admina, oferta, zakup) pokazać powód, autora zmiany i zakup. Data wpisu z godziną, nie sam dzień. Wymaga powiązania wpisu z rezerwacją (kolumna `booking_id` w `lesson_ledger` albo odczyt z `lesson_requests` po czasie rozliczenia, ale nie zgadywać). Dotyczy też tabeli widocznej u kursanta, jeśli ją pokażemy.

**Do zrobienia: odzyskiwanie hasła** (zgłoszone 4.12.2026 przy teście 6a, gdy hasło konta Prospekta w D1 nie pasowało do `.test-accounts`).
- Problem: obieg logowania (Better Auth) nie ma „Nie pamiętasz hasła?” ani resetu hasła. Kursant, który zapomni hasło, nie ma jak wrócić na konto; dziś pomaga tylko ręczna zmiana skrótu w D1.
- Do zbudowania: link „Nie pamiętasz hasła?” na `/logowanie` → formularz z adresem e-mail (Turnstile, ta sama odpowiedź niezależnie od tego, czy konto istnieje) → e-mail z jednorazowym linkiem (Resend, szablon w Sanity, ważny krótko) → strona ustawienia nowego hasła; po zmianie wylogowanie pozostałych sesji. Funkcje `requestPasswordReset` / `resetPassword` w Better Auth; wszystkie teksty (etykiety, komunikaty błędów, e-mail) w Sanity, nie w kodzie. Dodać też zmianę hasła w „Moje konto” dla zalogowanego.

**Po prototypie: newsletter i zgoda marketingowa.**
- Na listę trafiają wyłącznie osoby z wyraźną zgodą marketingową: dziś `users.marketingConsent = 1` (checkbox przy rejestracji). Konta bez zgody i leady z Flow 5 (ich zgoda dotyczy tylko przygotowania oferty) nie trafiają.
- Zgoda zawsze przez osobny, **niezaznaczony** checkbox (RODO, motyw 32; TSUE C-673/17 Planet49; Prawo komunikacji elektronicznej). Nigdy domyślnie zaznaczona.
- Do zbudowania: zapis daty i źródła zgody (rejestracja, formularz, konto) z wersją treści zgody; wycofanie zgody tak łatwe jak jej wyrażenie (przełącznik w „Moje konto” i link „wypisz się” w każdym mailu); opcjonalny niezaznaczony checkbox zgody w formularzu Flow 5; segmenty/filtry odbiorców; wysyłka (np. Resend Broadcasts) z treścią w Sanity.
- Przed startem: treść zgody i polityki prywatności do sprawdzenia przez prawnika.

## 10. Kwestie otwarte (pytać właściciela, nie zgadywać)
- **Panel lektora (przy rozwoju do wersji dla zewnętrznych lektorów):** lektor dodaje podcasty przez własny panel w aplikacji, a dokument `podcast` w Sanity tworzy się automatycznie. Lektor nie pracuje w Sanity Studio. Do rozstrzygnięcia i kontynuacji.
- **Regulamin i polityka prywatności:** treść dostarcza właściciel; system tylko wersjonuje i zapisuje akceptację. **Regulamin musi zawierać:**
  - odstąpienie w 14 dni tylko od nieodbytych lekcji, składane przyciskiem „Odstąp od umowy” w „Moje konto”, rozliczenie proporcjonalne do ceny z umowy; lekcja przepadła liczy się jak odbyta; po 14 dniach zwrot wyłącznie z winy lektora;
  - rezerwacja terminów przy zakupie w oknie 4 tygodni (pakiet 8: 8 tygodni); lekcje z prezentu i oferty w oknie od otrzymania; nieumówione po oknie przepadają;
  - akceptacja rezerwacji przez lektora w 24 h, inaczej pełny zwrot;
  - zmiana terminu najpóźniej 24 h przed lekcją, raz na lekcję, za zgodą lektora; anulowanie ≥ 24 h przed zwraca lekcję do puli; anulowanie < 24 h i nieobecność = lekcja przepada;
  - brak Kontynuacji (lekcja próbna „Podcast + lekcja” za pełną cenę);
  - poziom deklarowany na odpowiedzialność kursanta, reklamacje poziomu tylko przy poziomie potwierdzonym; pakiet sprzedawany tylko przy dostępnych podcastach na poziomie kursanta;
  - rabat ilościowy w koszyku (wzór z rozdz. 3);
  - polecenia: 100 zł kodu po 300 zł wydanych przez poleconego w 30 dni, kod jednorazowy, ważny 3 mies., tylko za polecenie innej osoby (polecenie samego siebie unieważnia kod); niewykorzystana reszta kodu przepada;
  - IP przy rejestracji przechowywane 60 dni wyłącznie do oceny polecenia samego siebie (polityka prywatności).
- **Do prawnika:** zapisy o odstąpieniu i zgodach (treści `purchase.consent.*` w Sanity), krótkie okno rezerwacji przy pakiecie (ryzyko klauzuli niedozwolonej), przepadek lekcji, przechowywanie IP.
- **Do potwierdzenia:** czy w pakietach obowiązuje limit „jedna lekcja tygodniowo” (dziś niewymuszany: kursant może wybrać kilka lekcji w jednym tygodniu, byle w oknie).
