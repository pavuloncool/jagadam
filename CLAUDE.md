# Jagadam — instrukcja dla Claude Code

Platforma do nauki angielskiego dla dorosłych (poziom pre-intermediate+). Dwa problemy, które rozwiązuje: „nie rozumiem, co mówią” (podcasty z ćwiczeniami) i „nie umiem mówić” (lekcje 1:1 z lektorem).
Właściciel i jedyny lektor na start: Paweł Kuligowski. Domena: **jagadam.online**. Repo: github.com/pavuloncool/jagadam, lokalnie w `/Users/pa/projects/jagadam`.

Budujemy **prototyp: pięć flowów, jeden po drugim**. Kolejny flow zaczynamy dopiero, gdy poprzedni przechodzi swój scenariusz testowy.

---

## 1. Zasady nadrzędne (obowiązują w każdym zadaniu)

1. **Minimalny UI.** Wygląd jak okno czatu AI: czysty HTML, jeden mały plik CSS, systemowy font z obsługą cyrylicy. Bez bibliotek komponentów, bez GSAP, bez animacji, bez ikon. Kryterium odbioru to scenariusz testowy, nie wygląd.
2. **Cały tekst widoczny dla użytkownika jest w Sanity, nie w kodzie.** Dotyczy etykiet interfejsu, przycisków, e-maili, komunikatów błędów, regulaminu i polityki prywatności (z wersjonowaniem) oraz opisów i spisów treści podcastów. W kodzie są tylko klucze. Teksty interfejsu leżą w Studio w dokumentach „Teksty stron”: **jeden dokument na URL** (`/konto`, `/podcast/[id]`…), zakładki = sekcje strony; teksty używane pod kilkoma URL-ami są w „Elementy wspólne”, panel admina to jeden dokument z zakładką na URL. Definicja: `sanity/copyFields.ts`. Nowy tekst = pole w `copyFields.ts` (klucz, opis dla redaktora) + treść w Studio; `node scripts/copy-check.ts` sprawdza, czy każdy klucz z kodu ma pole. Nowa strona (landing, „O mnie”, kontakt) = nowy dokument w `COPY_DOCS`. **Jedyny wyjątek:** płatne ćwiczenia i odpowiedzi trzymamy w D1, bo dataset Sanity na darmowym planie jest publiczny.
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

## 3. Produkty i ceny (MVP)

| Produkt | Cena | Co daje |
|---|---|---|
| Podcast z biblioteki | 49 zł | Dostęp do jednego podcastu z ćwiczeniami |
| Podcast + lekcja | 149 zł | Podcast (wybierany przy zakupie) + 1 lekcja 50'+30'. Można kupować wielokrotnie. |
| Pakiet 4 lekcji | 549 zł | 4 × (podcast + lekcja): 4 lekcje + 4 podcasty do wyboru po zakupie |
| Kontynuacja pakietu | 400 zł | 3 × (podcast + lekcja): 3 lekcje + 3 podcasty do wyboru. Tylko w 30 dni po zakupie „Podcast + lekcja”, raz na taki zakup (149 + 400 = 549 zł). |
| „Podcasty i lekcje specjalnie dla Ciebie” | od 99 zł / podcast; od 199 zł / podcast z lekcją; albo oferta indywidualna | Zamówienie przez formularz (Flow 5) |
| Demo | 0 zł | Jeden darmowy podcast demo. Żadna pełna treść nie jest za darmo. |

Jedna lekcja to de facto **dwa spotkania: 50 min + 30 min**. Nie ma lekcji bez podcastu ani osobnej „lekcji próbnej”: wejściem jest „Podcast + lekcja”. Kontynuacja to osobny produkt w Stripe (bez kuponów i rabatów).

Ceny trzymamy w Stripe (Products/Prices); w kodzie tylko `price_id` w konfiguracji. Opisy produktów w Sanity.

---

## 4. Model danych D1 (punkt wyjścia; Claude Code może go doprecyzować)

- `users`: tabele Better Auth + pola `role` (`admin` | `user`), `referral_code` (unikalny, np. `JULIA100`), `referred_by_user_id`, `referred_at`, `marketing_consent`, `terms_version_accepted`, `last_login_at`.
- `purchases`: `user_id`, `stripe_session_id`, `stripe_payment_intent`, `product_type`, `amount_pln`, `status` (`paid` | `refunded` | `needs_review`), `created_at`, `base_purchase_id` (Kontynuacja → zakup „Podcast + lekcja”).
- `podcast_picks`: wybory podcastów z pakietu (4) lub Kontynuacji (3): `purchase_id`, `picks_total`, `picks_used`.
- `entitlements`: `user_id`, `podcast_id` (= `_id` dokumentu w Sanity), `source` (`purchase` | `gift` | `demo`).
- `lesson_balance`: `user_id`, `lessons_total`, `lessons_used` (zmienia tylko webhook albo admin). Jednostka to „lekcja 50'+30'”.
- `exercises`: `podcast_id`, `order`, `type` (np. `gap`, `choice`, `open`), `prompt`, `answer`, `explanation`. Treść płatna, nigdy nie trafia do Sanity.
- `exercise_attempts`: `user_id`, `exercise_id`, `answer`, `correct`, `created_at`.
- `playback_progress`: `user_id`, `podcast_id`, `position_sec`, `updated_at`.
- `referral_rewards`: `ambassador_id`, `referee_id`, `code` (np. `FREE-JULIA-7K2Q`, jednorazowy), `expires_at` (+3 mies.), `redeemed_at`.
- `leads`: zgłoszenia z formularza Flow 5.
- `stripe_events`: `event_id` (PK); służy do idempotencji.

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

## 7. Zasady poleceń (Flow 4)

1. Zakładka konta **„Poleć”** pokazuje link `https://jagadam.online/?kod=JULIA100` oraz przyciski udostępniania (Web Share API + kopiuj).
2. Wejście przez link zapisuje kod w cookie (30 dni). Przy rejestracji kod zostaje przypięty do konta (`referred_by_user_id`, `referred_at`).
3. Polecona osoba **płaci za próbę**: podcast (49 zł) albo „Podcast + lekcja” (149 zł). Darmowe jest tylko demo.
4. Zakup „Podcast + lekcja” (149 zł) wlicza się do pakietu przez 30 dni, przez produkt **Kontynuacja** (400 zł). Innych odliczeń nie ma.
5. Nagroda: jeśli polecona osoba w ciągu **30 dni od `referred_at`** kupi **pakiet albo Kontynuację** (rozpoznawane po typie produktu, nie po kwocie) **albo** podcasty o łącznej wartości ≥ `REFERRAL_PODCAST_THRESHOLD` (245 zł = 5 × 49 zł, w konfiguracji), ambasador dostaje e-mailem **unikalny, jednorazowy kod** na darmową lekcję 50'+30', ważny 3 miesiące.
6. Liczba nagród dla jednego ambasadora jest nieograniczona; jedna polecona osoba daje najwyżej jedną nagrodę.
7. Admin widzi listę: ambasador → polecony → płatność → wydany kod → status.
8. Zwrot pieniędzy w ciągu 30 dni (`charge.refunded`) unieważnia niewykorzystany kod.

---

## 8. Kolejność prac i scenariusze testowe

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
Julia wybiera produkt → Stripe Checkout (PLN, BLIK/P24/karta/Klarna; checkbox zgody na natychmiastowy dostęp do treści cyfrowej i utratę prawa odstąpienia) → webhook `checkout.session.completed` zapisuje `purchases` i nadaje `entitlements` lub zwiększa `lesson_balance` → e-mail z potwierdzeniem → Customer Portal dostępny z konta.
**Test:** podwójne wysłanie tego samego eventu nie dubluje dostępu; `charge.refunded` cofa dostęp lub saldo; ponowne wejście na stronę sukcesu niczego nie nadaje (nadaje tylko webhook).

**Decyzje wdrożeniowe Flow 2 (zrealizowane):**
- Ceny w Stripe po `lookup_key` (`scripts/stripe-setup.mjs`): `jagadam_podcast`, `jagadam_podcast_lesson` (149), `jagadam_lesson_package_549`, `jagadam_package_continuation` (400); `price_id` w `wrangler.jsonc`. Stara cena pakietu 499 zarchiwizowana.
- Podcast w „Podcast + lekcja” wybiera się przy zakupie; podcasty z pakietu i Kontynuacji kursant wybiera **po zakupie** w katalogu (`/api/package/pick`, `podcast_picks`, atomowe `picks_used < picks_total`).
- Kontynuacja: raz na każdy zakup „Podcast + lekcja”, w 30 dni od niego; przy kilku uprawniających zakupach bierzemy najstarszy (`getContinuationBase`). Pilnuje tego częściowy unikalny indeks na `purchases.base_purchase_id`. Gdy dwie równoległe sesje trafią na ten sam zakup bazowy, druga dostaje status `needs_review` (nic nie nadane, e-mail do admina, zwrot decyduje admin).
- `purchases.lessons_granted` trzyma faktycznie nadane lekcje. Zwrot pakietu/Kontynuacji odejmuje je i usuwa `podcast_picks` oraz wybrane z nich dostępy; po zwrocie Kontynuacji zakup bazowy znów uprawnia do niej (w 30 dniach). Zwrot „Podcast + lekcja” z istniejącą Kontynuacją: tylko −1 lekcja i jego podcast; resztę koryguje admin.
- Nadaje wyłącznie webhook; BLIK/P24 mogą przyjść jako `checkout.session.async_payment_succeeded`.

### Flow 3: słuchanie z ćwiczeniami
Julia otwiera kupiony podcast → player (rozdz. 6) → ćwiczenia pod playerem → wysyła odpowiedzi → widzi wynik i wyjaśnienia → wraca później i player startuje od zapisanej pozycji.
**Test:** podpisany URL wygasa; trzecie urządzenie wylogowuje pierwsze; odpowiedzi nie są widoczne w źródle strony przed wysłaniem.

### Flow 4: polecenia
Według rozdz. 7. Julia udostępnia link → Magda się rejestruje → kupuje „Podcast + lekcja” (149 zł) → w ciągu 30 dni dokupuje Kontynuację (400 zł) → Julia dostaje e-mail z kodem → kod realizuje się raz i dodaje 1 lekcję do salda Julii.
**Test:** zakup po 31 dniach nie daje nagrody; drugi zakup Magdy nie daje drugiej nagrody; ponowne użycie kodu jest odrzucone; zwrot unieważnia niewykorzystany kod.

### Flow 5: oferta indywidualna
Prospekt wypełnia formularz „Podcasty i lekcje specjalnie dla Ciebie” (cel, branża, poziom, liczba podcastów i lekcji; Turnstile) → zapis do `leads` → e-mail do `admin@` i potwierdzenie do prospekta (Resend) → admin w panelu tworzy ofertę z ceną → system wysyła prospektowi link do Stripe Checkout (jednorazowa cena lub Payment Link) → po zapłacie ten sam mechanizm co we Flow 2.
**Test:** pełna ścieżka od formularza do opłaconej oferty i nadanego dostępu.

**Decyzje wdrożeniowe Flow 5 (zrealizowane):**
- Formularz `/specjalnie-dla-ciebie` (bez konta; Turnstile weryfikowany w `/api/leads`; wymagana akceptacja polityki prywatności, wersja zapisana w `leads.privacy_version`; najwyżej 3 zapytania z adresu na dobę).
- Oferty w tabeli `offers` (migracja 0008): cena, lekcje, podcasty z biblioteki nadawane od razu, podcasty „do przygotowania” (admin przypisuje je do opłaconego zakupu, gdy są gotowe; zwrot je cofa). Nowa oferta anuluje poprzednią nieopłaconą. Panel: `/admin/zapytania`.
- Link `/oferta/<token>` (losowy token). Płatność wymaga konta: niezalogowany idzie do rejestracji/logowania z powrotem na ofertę. Oferta przypina się do konta, które pierwsze przeszło do płatności; opłacić można ją raz (unikalny indeks `purchases.offer_id`, druga płatność → `needs_review`).
- Checkout z `price_data` (kwota z oferty), `product_type = custom_offer`; nadaje ten sam webhook (`fulfillCheckout`), z wpisem w `lesson_ledger`. Oferta indywidualna nie liczy się do nagrody za polecenie (nie ma jej w rozdz. 7).
- Podcast na zamówienie: pole `isPrivate` w Sanity ukrywa go w katalogu i w sprzedaży.

### Etap 6: porządki w koncie kursanta (po zaliczeniu Flow 5, przed językiem ukraińskim)
Zgłoszone przez właściciela przy teście Flow 5. Kursant, który opłacił ofertę indywidualną, z „Moje konto” → „Zobacz wszystkie podcasty i lekcje” trafia do zwykłego katalogu: pakiet za 549 zł, „Kup podcast”, „Podcast z lekcją”. Wygląda to tak, jakby po zapłacie musiał płacić znowu.
- „Moje konto” pokazuje to, co już opłacone: ofertę indywidualną (lekcje, podcasty na zamówienie „gotowe X z Y, dostaniesz e-mail”), pakiet i wybory podcastów.
- Link z konta i katalog nie mogą sugerować ponownego zakupu tego, co kursant już ma; oferty sprzedażowe dopiero jako wyraźnie osobna sekcja „Dokup”.
- Przy okazji: surowe kody błędów Better Auth (np. `INVALID_TOKEN`) na „Moje konto” zamieniamy na teksty z Sanity, tak jak na stronie oferty.
**Test:** Prospekt po opłaceniu oferty indywidualnej widzi na koncie, co kupił i co jest w przygotowaniu, i nigdzie nie jest prowadzony do płatności za to samo.

**Decyzje wdrożeniowe Etapu 6 (zrealizowane):**
- „Moje konto”: sekcja „Twoje zamówienia specjalnie dla Ciebie” (opłacone, niezwrócone oferty: lekcje, „gotowe X z Y” z listą gotowych podcastów na zamówienie); zawiadomienie o ofercie czekającej na płatność (`offers.status = 'sent'`, przypięta do konta albo wysłana na jego adres) z linkiem `/oferta/<token>`; odznaka „na zamówienie”. Link na dole: „Dokup podcasty lub lekcje” → `/podcasty#dokup`.
- Liczenie podcastów na zamówienie jest jedno (`DELIVERED_COUNT_SQL`, `listUserOffers` w `lib/offers.ts`): konto, panel `/admin/zapytania/[id]` i przypisywanie podcastu.
- Katalog: zalogowany z zakupami widzi najpierw „Twoje podcasty” (bez demo, także na zamówienie) **tylko z „Słuchaj”**, potem osobną sekcję „Dokup” (`#dokup`): pakiet albo Kontynuacja i wyłącznie nieposiadane podcasty. Niezalogowany i konto bez zakupów: katalog jak wcześniej.
- Umawianie lekcji bez kalendarza (migracja 0009, `lib/lessons.ts`): `lesson_requests` ma status `new` → `scheduled` (daty spotkań 50' i 30', czas lokalny Warszawy, drugie można dopisać później) → `done` albo `cancelled`. Admin umawia przy prośbie albo bez niej (`/admin/uzytkownicy/[id]#lekcje`); nie da się umówić więcej lekcji, niż zostało w saldzie. „Odbyta” zużywa lekcję z salda tak jak wcześniej. Kursant widzi umówione terminy; formularz „Umów lekcję” tylko gdy ma lekcję bez terminu i bez czekającej prośby. Pulpit `/admin`: prośby czekające, umówione lekcje, lekcje bez terminu.
- `?error=` / `?ok=` przechodzą przez `messageKey` (`lib/messages.ts`): tylko klucze z dozwolonych prefiksów; kody Better Auth (np. `INVALID_TOKEN`) → `auth.errVerifyLink`, reszta jest pomijana.


### Etap 7: ryzyka sprzedaży z góry (kod napisany, migracja 0012; niezacommitowany i nieprzetestowany na Macu, patrz „Następne zadanie”)
Decyzje właściciela (30.11.2026): ważność 3 miesiące; zwrot za niewykorzystane = zapłacone − ceny katalogowe tego, co wykorzystane; pakiet liczony tylko z podcastów z poziomu kursanta.
- **Poziom kursanta** (`users.level`, `levelDeclaredAt`, `levelVerifiedAt`; `lib/level.ts`, `lib/levelList.ts`): wymagany przy rejestracji, zmiana w „Moje konto” (`/api/account/level`; zmiana kasuje potwierdzenie), potwierdzenie przez admina w karcie kursanta („Zapisz i potwierdź”). Poziom deklarowany sam = reklamacje „za trudne / za łatwe” nieuwzględniane (regulamin; komunikacja na froncie www po prototypie).
- **Dostępność pakietu** (`packageAvailability` w `lib/sale.ts`): pakiet (4 wybory) i Kontynuację (3) da się kupić tylko, gdy w sprzedaży jest co najmniej tyle podcastów z poziomu kursanta, których jeszcze nie ma, ile będzie miał ważnych wyborów po zakupie. Wybierać wolno z każdego poziomu. Sprawdza `/api/checkout`, `/zakup/[product]` i katalog; bez poziomu najpierw ustawienie poziomu. Kontynuacja zablokowana brakiem podcastów nie przedłuża swojego 30-dniowego okna (decyduje admin).
- **Własność:** „Podcast + lekcja” nie przejdzie dla podcastu, który kursant już ma (checkout i strona zakupu).
- **Ważność** (`lib/validity.ts`, `VALIDITY_MONTHS = 3`): wybory podcastów (`podcast_picks.expires_at`) i lekcje w transzach (`lesson_grants`: zakup, nagroda za polecenie od wykorzystania kodu, prezent admina, `opening` dla sald sprzed migracji). Oferta indywidualna: ważność ustawia admin (`offers.validity_months`, 1–24, domyślnie 3). Lekcje odbyte, umówione i czekające na termin zużywają transze od najwcześniej wygasającej, więc umówienie przed datą ważności chroni lekcję. Cron 03:30 UTC (`expireLessons`) zdejmuje wolne lekcje z wygasłych transz (saldo w dół, wpis `expired` w historii). Daty ważności: „Moje konto”, strona zakupu, oferta, karta kursanta.
- **Zwrot za niewykorzystane** (`quoteUnusedRefund` / `refundUnused` w `lib/purchases.ts`): przycisk w karcie kursanta przy „Podcast + lekcja”, pakiecie i Kontynuacji (oferty indywidualne: ręcznie w Stripe). Kwota = zapłacone − wykorzystane podcasty × cena podcastu − wykorzystane lekcje × (cena „Podcast + lekcja” − cena podcastu); ceny ze Stripe. Wykorzystane = odbyte, umówione, czekające i przeterminowane. Jeden zwrot częściowy na zakup (`purchases.refunded_amount`). Najpierw zwrot w Stripe (Idempotency-Key), potem zabranie niewykorzystanych lekcji i wyborów; unieważnia niewykorzystany kod nagrody jak pełny zwrot. `charge.refunded` z częściowym zwrotem tylko się zapisuje; pełny zwrot cofa cały zakup jak wcześniej.
- **Spory (chargeback):** webhook `charge.dispute.created` → `purchases.dispute_status = 'open'` + e-mail `admin.dispute` do `admin@`; `charge.dispute.closed` z `lost` cofa zakup jak pełny zwrot, inne statusy tylko się zapisują. Zakup ze sporem nie ma przycisku zwrotu.
- **Panel `/admin`:** „Podcasty a wybory wg poziomu” (w sprzedaży, kursanci, niewykorzystane wybory): gdzie nagrać kolejne podcasty.
- **Do zrobienia przez właściciela:** `npm run studio:deploy` (nowe pola tekstów), potem wgranie treści z `scripts/copy-0012.json` (Claude przez Sanity MCP); w Stripe Dashboard dodać zdarzenia `charge.dispute.created` i `charge.dispute.closed` do endpointu webhooka; zapisy w regulaminie (rozdz. 10).

### Następne zadanie: prompt Etapu 7–8 (czeka na sygnał właściciela)
Gdy właściciel napisze, że skończył test MVP z `docs/INSTRUKCJA.md`, wykonujemy `docs/PROMPT-CLAUDE-CODE-etap-7-8.md` w całości: najpierw Część A (sprawdzenie i domknięcie Etapu 7: typecheck, copy-check, build, migracja lokalna, teksty z `scripts/copy-0012.json` w Sanity, scenariusze z INSTRUKCJA, przegląd `refundUnused` / `shrinkGrants` / `packageAvailability`, commit), potem Część B (Etap 8: kalendarz). Wcześniej nie zaczynamy. Decyzji właściciela zapisanych w prompcie nie zmieniamy bez pytania; migracja `--remote` i push tylko po potwierdzeniu.

### Etap 8: kalendarz (Część B promptu Etapu 7–8)
Decyzje właściciela (30.11.2026): własna logika (bez Cal.com); zajętość z kalendarza Google właściciela przez prywatny adres iCal (sekret `GOOGLE_CALENDAR_ICS_URL`, `wrangler secret put`; tylko odczyt zajętości, bez Google API); kursant rezerwuje oba spotkania lekcji naraz (50' i 30' po nim); rezerwacja czeka na akceptację admina; przed płatnością za produkt z lekcją kursant widzi najbliższy wolny termin i, jeśli wypada po bieżącym tygodniu (do niedzieli), musi go zaakceptować checkboxem; rezerwacja dopiero po płatności w „Moje konto”.
Do ustalenia przy budowie: grafik tygodniowy i wyjątki (panel), minimalne wyprzedzenie rezerwacji, odstęp między 50' a 30', zasady anulowania 24 h (rozdz. 10).

---

## 9. Poza zakresem prototypu
wielu lektorów i Stripe Connect (prowizja), język ukraiński, B2B i dofinansowania z BUR, faktury i KSeF, praca nad wyglądem.

**Po prototypie: newsletter i zgoda marketingowa.**
- Na listę trafiają wyłącznie osoby z wyraźną zgodą marketingową: dziś `users.marketingConsent = 1` (checkbox przy rejestracji). Konta bez zgody i leady z Flow 5 (ich zgoda dotyczy tylko przygotowania oferty) nie trafiają.
- Zgoda zawsze przez osobny, **niezaznaczony** checkbox (RODO, motyw 32; TSUE C-673/17 Planet49; Prawo komunikacji elektronicznej). Nigdy domyślnie zaznaczona.
- Do zbudowania: zapis daty i źródła zgody (rejestracja, formularz, konto) z wersją treści zgody; wycofanie zgody tak łatwe jak jej wyrażenie (przełącznik w „Moje konto” i link „wypisz się” w każdym mailu); opcjonalny niezaznaczony checkbox zgody w formularzu Flow 5; segmenty/filtry odbiorców; wysyłka (np. Resend Broadcasts) z treścią w Sanity.
- Przed startem: treść zgody i polityki prywatności do sprawdzenia przez prawnika.

## 10. Kwestie otwarte (pytać właściciela, nie zgadywać)
- **Panel lektora (przy rozwoju do wersji dla zewnętrznych lektorów):** lektor dodaje podcasty przez własny panel w aplikacji, a dokument `podcast` w Sanity tworzy się automatycznie. Lektor nie pracuje w Sanity Studio. Do rozstrzygnięcia i kontynuacji.
- Treść regulaminu i polityki prywatności (właściciel dostarcza; system tylko wersjonuje i zapisuje akceptację).
- **Regulamin musi zawierać (Etap 7):** ważność lekcji i wyborów podcastów 3 miesiące od zakupu (oferta: wg oferty), przepadek niewykorzystanych i nieumówionych; zasadę zwrotu za niewykorzystane (ceny katalogowe tego, co wykorzystane); poziom deklarowany na odpowiedzialność kursanta i reklamacje poziomu tylko przy poziomie potwierdzonym; pakiet sprzedawany tylko przy dostępnych podcastach na poziomie kursanta. Do sprawdzenia przez prawnika (prawo odstąpienia od niewykorzystanej części treści cyfrowych i usług).
- **Warunki anulowania lekcji: do opracowania w regulaminie, potem do przeniesienia na system.** Dziś „Anuluj termin” w panelu zawsze zwraca lekcję do puli. Docelowo:
  - kursant anuluje **co najmniej 24 h** przed zaplanowaną lekcją → lekcja wraca do puli i umawiamy ją od nowa;
  - kursant anuluje **na mniej niż 24 h** → lekcja przepada (zużyta z salda z właściwą adnotacją w historii salda), a kursant dostaje e-mail **10 minut po zaplanowanej godzinie rozpoczęcia** lekcji.
  - Przed wdrożeniem ustalić z właścicielem: czy 24 h liczymy od spotkania 50' czy od każdego spotkania osobno (lekcja = 50' + 30'); czy kursant anuluje sam w „Moje konto”, czy przez e-mail, a w panelu admin wybiera rodzaj anulowania; czy ta sama zasada (przepadek + e-mail) dotyczy nieobecności bez anulowania; treść e-maila (Sanity).
