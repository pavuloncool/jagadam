# Prompt dla Claude Code: Etap 7 (korekta i domknięcie), Etap 8 (kalendarz i zakup z rezerwacją), Etap 9 (koszyk podcastów)

Pracujesz w repo Jagadam (`/Users/pa/projects/jagadam`). Najpierw przeczytaj `CLAUDE.md` (zwłaszcza „Etap 7”, „Etap 8”, rozdz. 10) i `docs/INSTRUKCJA.md` (3.5, 3.5a, 3.8, 10, 11). Zasady nadrzędne z `CLAUDE.md` obowiązują: cały tekst widoczny dla użytkownika w Sanity, idempotentne webhooki, sekrety tylko w Cloudflare / `.dev.vars`, minimalny UI. Raportuj tylko zmiany i wyniki.

Ten prompt **zastępuje** decyzje z `CLAUDE.md` tam, gdzie się różnią (ważność 3 mies., wybory podcastów po zakupie, rezerwacja po płatności, „Zwrot za niewykorzystane”). Po wdrożeniu zaktualizuj `CLAUDE.md` i `docs/INSTRUKCJA.md`, żeby opisywały stan końcowy.

Kolejność: 0 → A → B → C → D. Pytania z sekcji „Do ustalenia” zadaj właścicielowi **przed** kodem danej części, nie zgaduj.

---

## 0. Produkt i ceny (decyzje właściciela 30.11.2026, 23:32)

- **Lekcja = jedno spotkanie z lektorem, 50 minut.** Spotkania 30' nie ma. Usługi konwersacji na tym etapie nie wprowadzamy do platformy. Wszędzie, gdzie jest „50'+30'”, „dwa spotkania”, `meeting2_at`, „Spotkanie 30 min”: usuń lub zmień (kod, panel, „Moje konto”, `lib/lessons.ts`, `CLAUDE.md` rozdz. 3 i 6–8, teksty i e-maile w Sanity, opisy produktów, `docs/INSTRUKCJA.md`). Migracja: `meeting2_at` przestaje być używane (kolumnę można zostawić albo usunąć przebudową tabeli).
- **Cennik:**
  - podcast z biblioteki: **49 zł**,
  - podcast + lekcja 50': **129 zł** (było 149); to jest też „lekcja próbna” za pełną cenę,
  - pakiet 4 × (podcast + lekcja 50'): **490 zł** (było 549),
  - pakiet 8 × (podcast + lekcja 50'): **940 zł** (nowy produkt: `PRODUCTS` z 8 lekcjami i 8 podcastami, nowa cena w Stripe),
  - koszyk podcastów z rabatem ilościowym: część C.
- **Stripe:** nowe ceny przez `scripts/stripe-setup.mjs` (nowe `lookup_key`, np. `jagadam_podcast_lesson_129`, `jagadam_lesson_package_490`, `jagadam_lesson_package8_940`), stare 149 / 549 / 400 zarchiwizować, nowe `price_id` w `wrangler.jsonc`. Ceny tylko w Stripe, w kodzie `price_id`.
- **Kontynuacji nie ma (decyzja właściciela).** „Podcast + lekcja” za 129 zł to lekcja próbna za pełną cenę; potem kursant kupuje lekcje na sztuki albo tańszy pakiet. Żadnego odliczania ceny lekcji próbnej od pakietu. Usuń produkt `package_continuation` z kodu i UI: `needsBase`, `CONTINUATION_DAYS`, `getContinuationBase`, `purchases.base_purchase_id` w logice zakupu i zwrotu, indeks `purchases_one_continuation_idx` (migracja), komunikaty „Zobacz Kontynuację” w katalogu i „Moje konto”, `purchase.continuationCalc`, teksty i opis produktu w Sanity, cenę 400 w Stripe (zarchiwizować), wpisy w `CLAUDE.md` i `docs/INSTRUKCJA.md` (3.3, 5.2 – Magda kupuje teraz pakiet). Historyczne zakupy testowe z `base_purchase_id` mogą zostać w bazie.
- **Polecenia: nowa zasada, jak w Revolut (decyzja właściciela).** Hasło: **„Poleć znajomego. Gdy wyda u nas 300 zł, dostajesz 100 zł na kolejne zakupy.”** Zastępuje całą dotychczasową nagrodę (kod na lekcję, warunek „pakiet / Kontynuacja / podcasty ≥ 245 zł”, `REFERRAL_PRODUCTS`, `REFERRAL_PODCAST_THRESHOLD`).
  - Warunek: polecony w ciągu 30 dni od `referredAt` wyda łącznie **co najmniej 300 zł** na cokolwiek (podcasty, koszyk, „Podcast + lekcja”, pakiety, oferta indywidualna – do potwierdzenia z właścicielem), liczone z kwot faktycznie zapłaconych po zwrotach.
  - Nagroda: **kod promocyjny Stripe na 100 zł** (kupon `amount_off = 10000`, `currency = pln`, + kod promocyjny), jednorazowy (`max_redemptions = 1`), przypisany do klienta Stripe ambasadora, ważny 3 miesiące (`expires_at`). Kod możemy nadać sami (np. `JULIA-7K2Q`). Działa na dowolny zakup; kursant wpisuje go w Checkout (`allow_promotion_codes` albo `discounts` przy sesji, jeśli kod wybierany w aplikacji). Uwaga: sesja Checkout przyjmuje najwyżej jeden rabat, więc rabat koszyka (część C) licz w cenie (`price_data`), nie kuponem.
  - **Kiedy wydajemy:** po upływie 30 dni od `referredAt` (cron codziennie). Do tego czasu mija termin odstąpienia i rozliczają się zwroty, więc kodu nie trzeba cofać. Jeden polecony = najwyżej jeden kod; liczba poleconych bez limitu.
  - Zakup za 0 zł (kod ≥ wartości zamówienia): Checkout nie zbiera płatności, sesja ma `payment_status = no_payment_required` – webhook musi to obsłużyć tak samo jak `paid` (dziś nadaje tylko przy `paid`).
  - Zwrot kwoty przy zakupie opłaconym częściowo kodem: liczony od kwoty faktycznie zapłaconej; kod się nie odnawia.
  - Zakładka „Poleć”, e-mail z kodem, panel `/admin/polecenia` (polecony → wydana kwota w 30 dniach → kod → wykorzystany?), teksty w Sanity, rozdz. 7 `CLAUDE.md`, sekcja 5 `docs/INSTRUKCJA.md` (testy: 300 zł w 30 dniach → kod po 30 dniach; 299 zł → brak; zwrot obniżający sumę poniżej 300 → brak; kod jednorazowy i tylko dla ambasadora).
  - **Polecenie samego siebie** (drugie konto na nowy e-mail): regulamin – nagroda tylko za polecenie innej osoby, polecenie samego siebie unieważnia kod. Panel `/admin/polecenia` pokazuje sygnały do ręcznej oceny przed wydaniem kodu: ta sama karta (Stripe `payment_method.card.fingerprint` przy płatnościach ambasadora i poleconego), ten sam adres IP przy rejestracji (zapisuj IP przy zakładaniu konta, z uwzględnieniem RODO – tylko do tego celu, z okresem przechowywania), podobne imię/nazwisko. Admin może wstrzymać wydanie kodu (status „wstrzymany”) przed upływem 30 dni. Bez automatycznego blokowania.
  - Dotychczasowe kody „darmowa lekcja” (`referral_rewards`, realizacja w „Poleć”, `redeemReward`, transza `referral`): usuń po wdrożeniu; dane testowe można wyczyścić.
- **Okno rezerwacji: 4 tygodnie, dla pakietu 8: 8 tygodni** (decyzja właściciela).
- **Oferta indywidualna bez zmian:** ceny „od 99 zł / podcast, od 199 zł / podcast z lekcją” zostają (`OFFER_FROM_*` w `lib/offers.ts`); to wycena indywidualna, admin może podać dowolną wyższą kwotę. Zmienia się tylko treść: lekcja = 50'.
---

## A. Etap 7: kod istnieje, niezacommitowany, nieprzetestowany na Macu

Powstał w sesji Claude (czat) 30.11.2026. `tsc --noEmit` i `vite build` przeszły na kopii repo pod Linuksem; migrację 0012 sprawdzono na kopii lokalnej D1. Aplikacji nie uruchamiano.

W drzewie roboczym są też wcześniejsze niezacommitowane zmiany (m.in. `lib/sale.ts`, `lib/podcastNumber.ts`, migracje 0010–0011, panel podcastów). Przejrzyj `git status` / `git diff` przed commitem; jeśli się da, commituj osobno.

### Co jest w kodzie (stan po sesji czatu)
- `migrations/0012_validity_level_refunds.sql`: `users.level/levelDeclaredAt/levelVerifiedAt`, `podcast_picks.expires_at`, `purchases.refunded_amount/dispute_status`, `offers.validity_months`, tabela `lesson_grants` (transze lekcji z datą ważności), `lesson_ledger` z rodzajem `expired`.
- `lib/validity.ts` (`VALIDITY_MONTHS = 3`, `allocateGrants`, `freeByExpiry`, `shrinkGrants`, `expireLessons` w cronie 03:30 UTC), `lib/level.ts`, `lib/levelList.ts`, `lib/sale.ts` (`packageAvailability`), `app/(site)/_components/PackageUnavailable.tsx`, `app/api/account/level/route.ts`.
- `lib/purchases.ts`: transze i ważność w `fulfillCheckout`, `revokePurchase`, `refundCharge`, `handleDispute` (webhook `charge.dispute.created/closed`), `quoteUnusedRefund`, `refundUnused`, `picksByExpiry`.
- UI: poziom przy rejestracji i w „Moje konto”, potwierdzanie poziomu w panelu, daty ważności, dostępność pakietu wg poziomu, blokada zakupu posiadanego podcastu, „Podcasty a wybory wg poziomu” na `/admin`, pole ważności w ofercie.
- Teksty: pola w `sanity/copyFields.ts`, treści PL w `scripts/copy-0012.json`. Szablon e-maila `admin.dispute` jest już opublikowany w Sanity.

### Zostaje bez zmian
- Poziom kursanta: wymagany przy rejestracji, deklarowany na odpowiedzialność kursanta; potwierdza lektor; zmiana przez kursanta kasuje potwierdzenie. Reklamacji „za trudne / za łatwe” przy poziomie niepotwierdzonym nie uwzględniamy (komunikacja na froncie www po prototypie).
- Spory (chargeback), blokada zakupu posiadanego podcastu, panel poziomów.

### Korekty (decyzje właściciela 30.11.2026, wieczór)
1. **Zwroty: dwa tryby zamiast „Zwrot za niewykorzystane”.** Kursant nie oddaje wykupionych produktów po 14 dniach; pieniądze poza ustawowym odstąpieniem wracają tylko z winy właściciela.
   - **„Odstąpienie (14 dni)”** (art. 35 ustawy o prawach konsumenta): dostępne tylko w 14 dniach od zakupu i tylko za nieodbyte lekcje (umówiona, ale nieodbyta = niewykonana). Podcasty są dostarczone przy zakupie (część B), więc się ich nie zwraca. Kwota **proporcjonalna do ceny z umowy, nie do cennika**: `zwrot = zapłacone × (nieodbyte lekcje × wartość lekcji) ÷ wartość katalogowa zakupu`, gdzie wartość lekcji = cena „Podcast + lekcja” − cena podcastu, wartość katalogowa zakupu = suma cen katalogowych jego elementów (pakiet 4: 4 × 129 = 516, pakiet 8: 8 × 129 = 1032, koszyk z rabatem: suma przed rabatem). Wartość lekcji = 129 − 49 = 80 zł. Ceny ze Stripe. Przykłady: pakiet 4 za 490 zł, 0 lekcji odbytych: 490 × 320 / 516 = 303,88 zł; pakiet 8 za 940 zł, 0 odbytych: 940 × 640 / 1032 = 582,95 zł. Lekcja przepadła (anulowanie < 24 h, nieobecność) liczy się jak odbyta – zapisz to w regulaminie. W e-mailu do kursanta i w panelu pokaż wyliczenie (zapłacone, nieodbyte lekcje, wzór, kwota), żeby kwota była sprawdzalna. Usuń wyliczenie po cenach katalogowych (`podcastValue`/`lessonValue` w `quoteUnusedRefund`).
   - **„Zwrot z mojej winy”**: kwotę wpisuje admin (1 … zapłacone − już zwrócone), podpowiedź = kwota proporcjonalna jak wyżej; checkbox „potwierdzam”; wybór, czy zabrać nieodbyte lekcje, czy zostawić je jako rekompensatę.
   - Wspólne: najpierw Stripe (Idempotency-Key), potem D1; (kod polecający wydajemy dopiero po 30 dniach od wydatków poleconego, więc zwrot go nie cofa – część 0); brak przycisków przy sporze; limit kwoty sprawdzany po stronie serwera.
   - Przejrzyj ryzyko kolejności Stripe → D1: jeśli D1 padnie po udanym zwrocie, pieniądze wracają, a lekcje zostają. Rozważ dokończenie z webhooka `charge.refunded` (metadane refundu: `purchase_id`, `kind`).
2. **Ważność 3 miesiące znika z produktów z lekcjami.** Lekcje są rezerwowane przy zakupie (część B), w oknie 4 tygodni (pakiet 8: 8 tygodni). Mechanizm transz (`lesson_grants`, `expireLessons`) zostaje dla lekcji bez rezerwacji przy zakupie: prezent admina, oferta indywidualna (patrz „Do ustalenia” w części B). Wybory podcastów (`podcast_picks`, `/api/package/pick`, przycisk „Wybierz w ramach pakietu”, `picksByExpiry`, ważność wyborów) usuń po wdrożeniu części B; migracja porządkująca dla istniejących danych testowych.
3. **Zgoda przy zakupie** (`purchase.consent`): osobne teksty w Sanity zależnie od produktu.
   - Podcast (treść cyfrowa): zgoda na dostarczenie przed upływem 14 dni i przyjęcie do wiadomości utraty prawa odstąpienia (art. 38 ust. 1 pkt 13).
   - Produkty z lekcją: to samo dla podcastów **oraz** żądanie rozpoczęcia usługi (lekcje) przed upływem terminu na odstąpienie i przyjęcie do wiadomości, że prawo odstąpienia od lekcji wygasa po jej pełnym wykonaniu, a przy odstąpieniu kursant płaci za część wykonaną (art. 21 ust. 2, art. 35, art. 38 ust. 1 pkt 1). **Nie pisz, że prawo odstąpienia od lekcji przepada w chwili zakupu.**
   - Sprawdź, czy e-mail z potwierdzeniem zakupu (`purchase.confirmation`) zawiera treść udzielonej zgody (potwierdzenie na trwałym nośniku). Jeśli nie: dopisz zmienną do szablonu i wartość w `sendConfirmation`. Bez tego wyjątek dla podcastów nie działa, a termin na odstąpienie wydłuża się do 12 miesięcy.
4. Teksty: zamiast `admin.refund.unused` klucze dla dwóch trybów; zaktualizuj `copyFields.ts` i `scripts/copy-0012.json` (lub nowy plik z treściami dla tej zmiany).

### Zadania techniczne
1. `npm run typecheck`, `node scripts/copy-check.ts`, `npm run build`; `npm run db:migrate:local` (zdalnie dopiero po potwierdzeniu właściciela).
2. Teksty: poproś o `npm run studio:deploy` (albo wykonaj, jeśli Sanity CLI jest zalogowane), potem wgraj treści przez Sanity MCP (`patch_documents` + `publish_documents`; sprawdź wcześniej szkice tych dokumentów). Bez tego strona pokazuje klucze.
3. Przypomnij: Stripe Dashboard → Webhooks → endpoint → zdarzenia `charge.dispute.created`, `charge.dispute.closed`; przy części B także `checkout.session.expired`.
4. Test: suma `qty − expired` w `lesson_grants` = `lessons_total` po każdej operacji (zakup, zwrot, prezent ±, przepadek).

### Regulamin (treść dostarcza właściciel; przypomnij i wypisz w `CLAUDE.md`, rozdz. 10)
Odstąpienie w 14 dni tylko od nieodbytych lekcji, rozliczenie proporcjonalne do ceny; po 14 dniach zwrot wyłącznie z winy lektora; rezerwacja terminów przy zakupie w oknie 4 tygodni (pakiet 8: 8 tygodni); lekcja przepadła liczy się przy odstąpieniu jak odbyta; brak Kontynuacji (lekcja próbna za pełną cenę); zmiana terminu ≥ 24 h przed, raz na lekcję, za zgodą lektora; anulowanie/nieobecność < 24 h = lekcja przepada; akceptacja rezerwacji w 24 h, inaczej pełny zwrot; poziom deklarowany na odpowiedzialność kursanta; rabat w koszyku; polecenia: 100 zł kodu po 300 zł wydanych przez poleconego w 30 dni, kod jednorazowy, ważny 3 mies., tylko za polecenie innej osoby (polecenie samego siebie unieważnia kod). **Do prawnika:** zapisy o odstąpieniu i zgodach, krótkie okno rezerwacji przy pakiecie (ryzyko klauzuli niedozwolonej).

---

## B. Etap 8: kalendarz i zakup z rezerwacją (warunek sprzedaży lekcji)

### Decyzje właściciela
- **Własna logika**, bez Cal.com i bez Google API. Zajętość z kalendarza Google właściciela przez prywatny adres iCal (Google Calendar → ustawienia kalendarza → „Integracja kalendarza” → „Tajny adres w formacie iCal”); sekret `GOOGLE_CALENDAR_ICS_URL` (`wrangler secret put`, lokalnie `.dev.vars`), nigdy w repo ani w logach. Tylko odczyt.
- **Zakup = wybór + rezerwacja + płatność.** Przy każdym produkcie kursant najpierw wybiera podcasty (pojedynczy podcast: jeden; „Podcast + lekcja”: jeden; pakiet 4: 4; pakiet 8: 8; koszyk: dowolna liczba, część C), przy produktach z lekcjami **rezerwuje wszystkie lekcje** (każda lekcja = jedno spotkanie 50'), a dopiero potem przechodzi do Stripe Checkout.
- **Okno rezerwacji: 4 tygodnie** od dnia zakupu, **dla pakietu 8: 8 tygodni**. Wszystkie lekcje z zakupu muszą się w nim zmieścić (w obu pakietach jedna lekcja tygodniowo).
- **Akceptacja właściciela w 24 h.** Opłacona rezerwacja ma status „czeka na akceptację”; właściciel dostaje e-mail (`kontakt@`) i akceptuje albo odrzuca w panelu. Brak decyzji w 24 h albo odrzucenie = **automatyczny pełny zwrot** zakupu (z winy właściciela) i e-mail do kursanta. Cron / zaplanowane sprawdzanie co najmniej co godzinę.
- **Zmiana terminu przez kursanta:** najwcześniej 24 h przed spotkaniem, **raz na lekcję**, nowy termin w oknie zakupu (4 tygodnie, pakiet 8: 8 tygodni), **za akceptacją właściciela** (do akceptacji obowiązuje stary termin; odrzucenie = stary termin zostaje).
- Dostęp do wybranych podcastów nadaje webhook po płatności (podcasty są wtedy dostarczone).
- Dotychczasowe „najbliższy wolny termin + checkbox, jeśli po bieżącym tygodniu” i „rezerwacja po płatności” **przestają obowiązywać** (kursant sam wybiera daty).

### Wymagania techniczne
- **Wolne sloty** = grafik tygodniowy − wyjątki (urlop) − zajętość z iCal (wydarzenia cykliczne, strefy czasowe; biblioteka np. `ical.js`, sprawdź działanie na Workers) − rezerwacje (opłacone, czekające, trzymane) − bufor. Cache iCal 5–10 min; błąd pobrania iCal **blokuje** rezerwację (nie pokazuj fałszywie wolnych terminów).
- **Trzymanie slotów na czas płatności: 30 minut**, zgodnie z minimum Stripe (decyzja właściciela). Rezerwacja tymczasowa z `hold_expires_at` = `expires_at` sesji Checkout (teraz + 30 min). Webhook `checkout.session.completed` / `async_payment_succeeded` zamienia trzymanie w rezerwację „czeka na akceptację”; `checkout.session.expired` i upływ czasu zwalniają sloty. Płatności asynchroniczne (BLIK, P24): trzymanie do potwierdzenia płatności.
- **Bez podwójnej rezerwacji:** unikalność slotu (np. indeks na początku spotkania przy aktywnych statusach) i sprawdzenie w jednym batchu D1; dwie równoległe próby: przechodzi jedna, druga wraca do wyboru terminów.
- Rezerwacje oprzyj na `lesson_requests` (statusy, `meeting1_at`; `meeting2_at` już nieużywane) albo nowej tabeli powiązanej z `purchases`; saldo (`lesson_balance`, `lesson_ledger`) ma się zgadzać: lekcja z zakupu jest od razu umówiona; „Odbyta” zużywa saldo jak dziś.
- Strona zakupu: krok 1 wybór podcastów (tylko wystawione, nieposiadane; filtr/sortowanie po poziomie kursanta; dla pakietu wymagane podcasty z poziomu kursanta jak w `packageAvailability`), krok 2 terminy, krok 3 podsumowanie + zgoda (A.3) + płatność. Metadane Checkout: wybrane podcasty i identyfikatory trzymanych slotów (limit metadanych Stripe: 50 kluczy, 500 znaków na wartość; przy wielu podcastach trzymaj koszyk w D1 i przekaż jego id).
- Panel: grafik tygodniowy i wyjątki; lista rezerwacji czekających na akceptację (z licznikiem do 24 h); akceptacja/odrzucenie rezerwacji i zmian terminów.
- „Moje konto”: terminy, status akceptacji, zmiana terminu (zasady wyżej).
- Wszystkie teksty i e-maile w Sanity (nowe pola w `copyFields.ts`, szablony e-maili: nowa rezerwacja do akceptacji, akceptacja, odrzucenie + zwrot, prośba o zmianę terminu, decyzja o zmianie).
- Testy w `docs/INSTRUKCJA.md` (nowa sekcja + lista kontrolna): wydarzenie w Google blokuje slot; zakup pakietu 4 = 4 podcasty + 4 lekcje 50' w 4 tygodniach; pakiet 8 = 8 + 8 → płatność → e-mail → akceptacja → terminy w „Moje konto”; brak akceptacji w 24 h → pełny zwrot i zwolnione sloty; porzucona płatność zwalnia sloty po wygaśnięciu sesji (30 min); dwie równoległe rezerwacje tego samego slotu – przechodzi jedna; zmiana terminu < 24 h niemożliwa, druga zmiana tej samej lekcji niemożliwa, zmiana czeka na akceptację.

### Do ustalenia z właścicielem przed kodem
- Godziny pracy na dni tygodnia, sposób wpisywania wyjątków.
- **Minimalne wyprzedzenie rezerwacji: 48 h (decyzja właściciela).** Sloty powstają wyłącznie z siatki godzin pracy z grafiku (pełne godziny albo stały krok siatki, do ustalenia), nigdy od bieżącej minuty. Najwcześniejszy termin = pierwszy wolny slot z grafiku, którego początek wypada co najmniej 48 h od chwili rezerwacji (rezerwacja o 23:11 w poniedziałek → pierwszy wolny slot w godzinach pracy od środy 23:11, np. czwartek 9:00). Przy akceptacji w 24 h zostaje min. 24 h między decyzją a spotkaniem. Do ustalenia: krok siatki (60 / 30 / 15 min).
- Bufor między lekcjami (np. 10 min przerwy) i maksymalna liczba lekcji dziennie.
- Czy przy odrzuceniu rezerwacji kursant może zamiast zwrotu wybrać inne terminy (propozycja: tak, 48 h na wybór, potem zwrot).
- Czy przy odrzuceniu / pełnym zwrocie zabieramy dostęp do podcastów (kursant mógł już słuchać). Decyzja „pełny zwrot” oznacza tak.
- Zasady anulowania (CLAUDE.md, rozdz. 10): anulowanie < 24 h i nieobecność = lekcja przepada; e-mail 10 min po zaplanowanym początku.
- **Lekcje bez rezerwacji przy zakupie**: prezent admina, oferta indywidualna (podcasty na zamówienie mogą nie być gotowe). Propozycja: rezerwacja po otrzymaniu w „Moje konto”, w oknie 4 tygodni od otrzymania (oferta: okno z oferty), z tą samą akceptacją; mechanizm transz z Etapu 7 pilnuje przepadku.

---

## C. Etap 9: koszyk podcastów z rabatem ilościowym

### Decyzja właściciela
Kursant może dodać kilka podcastów do koszyka i kupić je jednym zakupem. Każdy kolejny podcast obniża cenę o kilka procent, **maksymalnie 20%**. Wzór ma być stały i rynkowo racjonalny.

### Wzór rabatu (propozycja do zatwierdzenia przez właściciela)
Krzywa nasycenia oparta na stałej *e*: rabat rośnie z każdym podcastem, ale coraz wolniej, i nigdy nie przekracza 20%. Tak liczy się typowe rabaty ilościowe z malejącym przyrostem.

`rabat(n) = 20% × (1 − e^(−(n − 1) / 3))`, cena koszyka = `n × 49 zł × (1 − rabat(n))`, zaokrąglenie do grosza. Cena łączna zawsze rośnie z każdym podcastem (kolejny podcast nigdy nie obniża sumy).

- 1 podcast: 0%, 49,00 zł
- 2: 5,67%, 92,44 zł (46,22 zł / szt.)
- 3: 9,73%, 132,69 zł (44,23)
- 4: 12,64%, 171,22 zł (42,80)
- 5: 14,73%, 208,92 zł (41,78)
- 6: 16,22%, 246,31 zł (41,05)
- 8: 18,06%, 321,20 zł (40,15)
- 10: 19,00%, 396,88 zł (39,69)
- 12: 19,49%, 473,41 zł (39,45)

Parametry (20% i 3) w konfiguracji (`wrangler.jsonc`), nie na sztywno w kodzie. Pokaż kursantowi w koszyku rabat i cenę za sztukę.

### Do ustalenia przed kodem
- Zatwierdzenie wzoru i parametrów (wyżej).
- Czy w koszyku mogą być też „Podcast + lekcja” i czy rabat ich dotyczy (propozycja: koszyk tylko dla samych podcastów; produkty z lekcjami mają pakiet).

### Wymagania
- Koszyk w D1 (zalogowany kursant), tylko wystawione i nieposiadane podcasty.
- Cena liczona po stronie serwera; Checkout z `price_data` (jedna pozycja z listą podcastów w opisie), **bez kuponu** – jedyne miejsce na kupon w sesji zostaje dla kodu polecającego (część 0). Bez zaufania do kwot z przeglądarki.
- Webhook nadaje dostęp do wszystkich podcastów z koszyka; zgoda jak przy podcaście (A.3).
- Zwrot proporcjonalny (A.1) liczony od ceny zapłaconej po rabacie.
- Teksty w Sanity, testy w `docs/INSTRUKCJA.md`.

---

## D. Na koniec
- `CLAUDE.md` i `docs/INSTRUKCJA.md` opisują stan końcowy (usuń nieaktualne zapisy o wyborach podcastów, ważności 3 mies. dla produktów z lekcjami, rezerwacji po płatności, „Zwrot za niewykorzystane”).
- Raport: co zrobione, jak przetestować, co czeka na decyzję właściciela.
- Commit po zielonych testach; push dopiero na prośbę.
