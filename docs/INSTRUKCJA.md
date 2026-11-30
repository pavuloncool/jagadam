# Jagadam: instrukcja użytkownika i scenariusz testu MVP

Ta instrukcja prowadzi przez wszystkie przepływy z `CLAUDE.md` (Flow 1–5, panel admina, porządki w koncie z Etapu 6) oraz przez rzeczy działające w tle. Każdy rozdział to kilka kroków i lista tego, co masz zobaczyć. Na końcu jest lista kontrolna do odhaczenia.

Test robisz na **https://jagadam.pavulon-cool.workers.dev** ze **Stripe w trybie Sandbox**: żadna płatność nie jest prawdziwa.

---

## 0. Zanim zaczniesz

### Gdzie co jest

| Co | Adres |
|---|---|
| Aplikacja | https://jagadam.pavulon-cool.workers.dev |
| Panel admina | https://jagadam.pavulon-cool.workers.dev/admin |
| Sanity Studio (teksty, opisy podcastów, regulamin, e-maile) | https://jagadam.sanity.studio |
| Stripe Sandbox „Jagadam sandbox” | https://dashboard.stripe.com (przełącznik Sandbox) |
| Logi Workera (crony, błędy) | Cloudflare → Workers & Pages → `jagadam` → Logs |
| Kopie bazy | Cloudflare → R2 → `jagadam-backups` → `d1/` |

### Osoby testowe

Loginy i hasła są w pliku **`.test-accounts`** w repozytorium (sekcja „workers.dev”; plik jest w `.gitignore`). Wszystkie skrzynki są w domenie `@neoneon.online`, więc e-maile od Jagadam przychodzą naprawdę.

| Osoba               | Adres                     | Stan przed testem                                                                   |
| ------------------- | ------------------------- | ----------------------------------------------------------------------------------- |
| Admin (Ty)          | admin@jagadam.online      | gotowe, rola admin                                                                  |
| Julia (ambasadorka) | julia@neoneon.online      | **gotowe**: e-mail potwierdzony, kod polecający `JULIA321`, tylko demo, bez zakupów |
| Prospekt            | prospekt@neoneon.online   | konta nie ma; zakładasz je w rozdz. 1                                               |
| Magda               | magda@neoneon.online      | konta nie ma; zakładasz je w rozdz. 5 z linku Julii                                 |
| Ola, Ewa            | ola@ / ewa@neoneon.online | kont nie ma; potrzebne tylko do testów brzegowych poleceń (rozdz. 5.4–5.5)          |

Przy zakładaniu kont wpisuj hasła z `.test-accounts`.

### Płatności testowe (Stripe Sandbox)

| Metoda | Co wpisać |
|---|---|
| Karta | `4242 4242 4242 4242`, dowolna przyszła data, dowolny CVC |
| Karta z 3D Secure | `4000 0027 6000 3184`, w okienku kliknij „Complete” |
| BLIK | kod `123456` |
| Przelewy24 | wybierz dowolny bank, na stronie testowej „Authorize” |
| Klarna | środowisko testowe Klarny (`payments.playground.klarna.com`): **tylko dane testowe, nigdy prawdziwa karta**. Gdy prosi o kartę („Add a payment method”): `4111 1111 1111 1111`, dowolna przyszła data, dowolny CVC. Kod SMS: `123456` |

### Jak się przełączać między osobami

Najprościej: każda osoba w osobnym oknie prywatnym albo innej przeglądarce. Admin w zwykłym oknie, kursant w oknie prywatnym. Zakładki Admina nie trzeba zamykać.

### Kolejność

Rozdziały tworzą jedną historię i najlepiej iść po kolei: Prospekt poznaje stronę → Admin dodaje podcast → Julia kupuje i słucha → Julia poleca Magdę → lekcje → Prospekt zamawia ofertę indywidualną. Całość zajmuje około 2 godzin.

---

## 1. Flow 1: demo, rejestracja, potwierdzenie e-maila

**Kto:** Prospekt, w oknie prywatnym, bez logowania.

1. Otwórz stronę główną https://jagadam.pavulon-cool.workers.dev/. Zobaczysz „Jagadam: mówisz i rozumiesz” i sekcję „Posłuchaj darmowego podcastu demo”.
2. Kliknij **Odtwórz** w playerze demo. Nagranie gra bez konta. Kliknij pozycję w „Spis treści” (np. „Spokojny weekend w domu”): player przeskakuje w to miejsce.
3. Kliknij **Słuchaj i ćwicz →**. Pod playerem są „Ćwiczenia”, ale zamiast sprawdzania jest przycisk „Załóż darmowe konto, żeby sprawdzić odpowiedzi”.
4. **Test dostępu do płatnego audio:** w tym samym oknie otwórz
   `https://jagadam.pavulon-cool.workers.dev/api/audio/podcast-test-paid`
   Powinieneś zobaczyć błąd **401** (brak sesji), a nie nagranie. ✅
5. Kliknij **Załóż konto** (górne menu). Wpisz imię „Prospekt”, `prospekt@neoneon.online` i hasło z `.test-accounts`.
6. Sprawdź formularz:
   - „Akceptuję regulamin” i „Zapoznałem(-am) się z polityką prywatności” są wymagane (spróbuj wysłać bez nich: pojawi się komunikat).
   - Checkbox zgody marketingowej („Chcę dostawać e-mailem informacje…”) jest **niezaznaczony**. Zostaw go niezaznaczonego.
   - Formularz ma widget Cloudflare Turnstile (bez Google reCAPTCHA).
   - **Poziom angielskiego** jest wymagany (wybierz B1); pod polem notka, że poziom deklarujesz sam i reklamacji z powodu niedopasowania poziomu nie uwzględniamy, jeśli nie potwierdził go lektor.
7. Kliknij **Załóż konto**. Pojawi się „Sprawdź skrzynkę prospekt@neoneon.online…”.
8. W skrzynce prospekt@ kliknij link potwierdzający. Trafisz na „Moje konto”.
9. Wyloguj się (**Wyloguj się**) i zaloguj ponownie na `/logowanie`. „Moje konto” pokazuje „Twoje podcasty” z podcastem demo (odznaka „demo”).

**Sprawdź jako Admin** (`/admin` → **Użytkownicy** → Prospekt): „e-mail potwierdzony”, „bez zgody marketingowej”, a w szczegółach wiersz „Regulamin: {wersja}, polityka prywatności: {wersja}”, czyli zapisane wersje dokumentów.

✅ Testy z CLAUDE.md: e-mail dochodzi; wersja regulaminu zapisana; nieuwierzytelniony `/api/audio/<płatny>` zwraca 401.

---

## 2. Panel admina: nowy podcast z ćwiczeniami

**Kto:** Admin. Potrzebujesz krótkiego pliku audio (MP3/M4A/AAC). Jeśli nie masz pod ręką, wygeneruj go na Macu:

```bash
say -v Samantha "Hello and welcome to Jagadam. Today we talk about ordering coffee." -o ~/Desktop/jagadam-test.aiff
```

```bash
afconvert -f m4af -d aac ~/Desktop/jagadam-test.aiff ~/Desktop/jagadam-test.m4a
```

1. W **Studio** (https://jagadam.sanity.studio) utwórz dokument **Podcast**: tytuł np. „TEST 5 — kawa (do usunięcia)”, slug, poziom, opis i 2 pozycje spisu treści (`startSec` 0 i 3). „Darmowe demo” i „Na zamówienie (ukryty w katalogu)” zostaw wyłączone. **Opublikuj**.
2. W panelu: **Podcasty**. Nowy podcast jest na liście (kolumna „Nagranie” pusta, „Ćwiczenia” 0, „W sprzedaży”: „w przygotowaniu”). Otwórz go.
3. W sekcji „Nagranie” wybierz plik i kliknij **Wgraj nagranie**. Pojawi się „Nagranie wgrane.”
4. Dodaj 3 ćwiczenia (**Dodaj ćwiczenie**), po jednym z każdego typu:
   - „Uzupełnij lukę”: treść z `___`, np. `Today we talk about ordering ___.`, odpowiedź `coffee`.
   - „Wybór jednej odpowiedzi”: opcje w osobnych liniach, odpowiedź równa jednej opcji.
   - „Pytanie otwarte”: odpowiedź jako przykładowa odpowiedź.
   Wpisz też wyjaśnienia. Sprawdź **↑ Wyżej / ↓ Niżej** (kolejność) i podgląd ćwiczenia.
5. **Julia go nie widzi i nie może go kupić:** zaloguj się jako Julia (okno prywatne).
   - W „Podcasty” nowego podcastu **nie ma** (jest „w przygotowaniu”).
   - Próba kupienia go „na skróty”: przycisk „Kup podcast – 49 zł” w katalogu prowadzi na stronę „Podsumowanie zamówienia” pod adresem `/zakup/podcast?podcast=<id podcastu>`. Id nowego podcastu widzisz w pasku adresu, gdy otworzysz go w panelu admina (`/admin/podcasty/<id>`). Wklej jako Julia adres `https://jagadam.pavulon-cool.workers.dev/zakup/podcast?podcast=<id>`: strona wraca do „Podcasty” z komunikatem „Tego podcastu nie ma w sprzedaży.”
   - Wejście na `/podcast/<id>` nie odtwarza nagrania i nie pokazuje ćwiczeń do rozwiązania.
   - **Wystawienie:** Admin → podcast → sekcja „Sprzedaż” → **Wystaw do sprzedaży** (przycisk jest nieaktywny, dopóki podcast nie ma nagrania i co najmniej jednego ćwiczenia). Julia odświeża „Podcasty”: podcast jest w sprzedaży („Kup podcast – 49 zł”). Admin → **Wycofaj ze sprzedaży**: znika z katalogu. Na koniec wystaw go ponownie.
6. **Prezent:** Admin → **Użytkownicy** → Julia → „Dostęp do podcastów” → wybierz nowy podcast → **Nadaj podcast (prezent)**. Komunikat „Podcast nadany jako prezent.”
7. Julia odświeża „Moje konto”: podcast jest w „Twoje podcasty”; po otwarciu gra i ma 3 ćwiczenia.
8. Admin: przy tym podcaście kliknij **odbierz**. Julia traci dostęp. Nadaj go jeszcze raz (przyda się w rozdz. 4).

✅ Test z CLAUDE.md: admin dodaje podcast z trzema ćwiczeniami; Julia go nie widzi, dopóki nie kupi lub nie dostanie prezentu. 

---

## 3. Flow 2: zakupy (Julia)

**Kto:** Julia; Admin sprawdza w panelu; Stripe Dashboard w trzeciej karcie.

Przy każdym zakupie: na stronie „Podsumowanie zamówienia” musisz zaznaczyć zgodę na natychmiastowy dostęp do treści cyfrowej i utratę prawa odstąpienia (bez niej: „Zaznacz zgodę…”). Potem **Przejdź do płatności** → Stripe Checkout w PLN.

**Kupujesz jako Julia**
### 3.1. Podcast 49 zł (karta) ✅ 
1. **Podcasty** → przy „TEST 2 — rozmowa o pracę” **Kup podcast – 49 zł** → zgoda → płatność kartą `4242…`.
2. Strona sukcesu: „Płatność przyjęta…”. Podcast jest w „Moje konto”.
3. E-mail z potwierdzeniem przychodzi na julia@; na kontakt@ przychodzi „Nowy zakup”.
4. **Odśwież stronę sukcesu** kilka razy. Admin → Użytkownicy → Julia → „Zakupy”: nadal **jeden** zakup.

### 3.2. Podcast + lekcja 149 zł (BLIK) ✅ 
1. Przy „TEST 3 — w restauracji” **Podcast z lekcją – 149 zł** → płatność BLIK `123456`.
2. Strona sukcesu może najpierw pokazać „Czekamy na potwierdzenie płatności…” i odświeżyć się sama (BLIK potwierdza się asynchronicznie).
3. „Moje konto”: podcast TEST 3, „Lekcje: Zostało 1 z 1”, oraz zaproszenie „Do {data} możesz dokupić Kontynuację pakietu za 400 zł”.

### 3.3. Kontynuacja 400 zł (Przelewy24) ✅ 
1. „Moje konto” → **Zobacz Kontynuację**. Podsumowanie liczy: lekcja 149 + Kontynuacja 400 = pakiet 549.
2. Zapłać przez Przelewy24.
3. „Moje konto”: „Zostało 4 z 4 lekcji”, „Podcasty do wyboru w ramach pakietu: 3.” → **Wybierz w katalogu** → przy podcaście **Wybierz w ramach pakietu (zostało 3)**. Wybierz jeden („Podcast dodany do Twojego konta.”).
4. Wejdź jeszcze raz na `/zakup/package_continuation`: Kontynuacji nie da się kupić drugi raz („Kontynuacja jest dostępna przez 30 dni od zakupu…, raz na taki zakup”).

### 3.4. Pakiet 4 lekcji 549 zł (Klarna ✅  albo karta 3D Secure) 
1. **Podcasty** → **Kup pakiet – 549 zł** → zapłać.
2. Saldo rośnie o 4 lekcje; wybory pakietu rosną o 4. Wybierz jeden podcast.

### 3.5. Katalog po zakupach (Etap 6) ✅ 
Julia otwiera **Podcasty**: najpierw „Twoje podcasty” tylko z przyciskiem **Słuchaj**, niżej osobna sekcja **„Dokup”** z pakietem i wyłącznie podcastami, których nie ma. Nic, co Julia już ma, nie ma przycisku zakupu.

Podcastu, który Julia ma, nie da się kupić także jako „Podcast z lekcją”: adres `/zakup/podcast_lesson?podcast=<posiadany>` przenosi do „Moje konto”.

### 3.5a. Poziom, ważność, dostępność pakietu (Etap 7)
Przed testem: `npm run studio:deploy` i wgrane teksty z `scripts/copy-0012.json` (inaczej zamiast tekstów zobaczysz klucze).
1. **Poziom bez wpisu:** konto sprzed zmiany (np. Julia) ma w „Moje konto” sekcję „Twój poziom” z prośbą o uzupełnienie. W katalogu zamiast przycisku pakietu: „Pakiet dobieramy do Twojego poziomu…” z linkiem „Ustaw poziom”. Ustaw B1.
2. **Pakiet niedostępny:** jeśli na poziomie B1 jest mniej wystawionych podcastów, których Julia nie ma, niż jej ważne wybory + 4, katalog i `/zakup/lesson_package` pokazują „Na poziomie B1 jest teraz X podcastów…”, a wysłanie formularza zakupu wraca na tę stronę. Wystaw w panelu tyle podcastów B1, żeby próg był spełniony: przycisk pakietu wraca.
3. **Ważność:** strona zakupu pakietu pokazuje „Lekcje i podcasty do wyboru z tego zakupu są ważne 3 miesiące od zakupu (do {data})”. Po zakupie „Moje konto” pokazuje „Do umówienia: N, ważne do …” i „N do wyboru do …”. Admin → Julia → „Ważność lekcji”: transze z datami.
4. **Przepadek (lokalnie):** w D1 cofnij `expires_at` jednej transzy Julii do przeszłości (`UPDATE lesson_grants SET expires_at = unixepoch() - 60 WHERE id = …`) i uruchom cron (`curl "http://localhost:8787/__scheduled?cron=30+3+*+*+*"` przy `wrangler dev --test-scheduled`). Wolne lekcje z tej transzy znikają z salda; „Historia salda” ma wpis „Przepadły (ważność)”. Lekcje umówione z tej transzy zostają.
5. **Poziom potwierdzony:** Admin → Julia → „Poziom” → B1 → **Zapisz i potwierdź**. W „Moje konto”: „potwierdzony przez lektora {data}”. Julia zmienia poziom na B2: potwierdzenie znika.

### 3.6. Customer Portal
„Moje konto” → **Płatności (Stripe)**. Otwiera się Stripe Customer Portal z historią płatności Julii. Wróć do aplikacji. ✅ 

### 3.7. Podwójne zdarzenie webhooka ✅ 
1. Stripe Dashboard (Sandbox) → lewy dolny róg **Developers** → na dole otwiera się panel **Workbench** → zakładka **Webhooks** (nagłówek „Event destinations”). Skrót: `https://dashboard.stripe.com/test/workbench/webhooks`.
2. Kliknij nazwę endpointu **jagadam-sandbox-checkout** (adres `…workers.dev/api/stripe/webhook`). Nie klikaj „…” na końcu wiersza.
3. Na stronie endpointu otwórz zakładkę **Event deliveries**. Widać tam listę wysłanych zdarzeń.
4. Znajdź zakup z 3.1. Klikaj kolejne zdarzenia `checkout.session.completed` i w treści zdarzenia (JSON po prawej) szukaj tych trzech pól naraz:
   - `"amount_total": 4900` (49 zł),
   - `"product": "podcast"` w `metadata`,
   - adres Julii w `customer_details.email`.
   Jeśli takich zdarzeń jest kilka, weź najstarsze. Do tego testu nadaje się każde opłacone zdarzenie Julii; 3.1 jest tu tylko po to, żeby było wiadomo, czego szukać w panelu admina.
5. Przy wybranym zdarzeniu kliknij **Resend**, potem **Refresh** nad listą. Na górze listy pojawia się nowa próba z oznaczeniem „Resent manually” i tym samym Event ID. Kliknij ją: status **200**, a w „Response” `"result": "duplicate"` (aplikacja rozpoznała zdarzenie i nic nie nadała).
6. Admin → Julia: liczba zakupów, dostępy i saldo **bez zmian**.

### 3.8. Zwroty
1. Stripe → Transactions → płatność 49 zł (TEST 2) → **Refund** (całość).
   Julia traci dostęp do TEST 2; Admin widzi status zakupu „zwrócony”.
2. Stripe → zwróć płatność za **Kontynuację** (400 zł).
   Saldo Julii spada o 3 lekcje; podcast wybrany w ramach Kontynuacji znika; w „Moje konto” znowu pojawia się „Zobacz Kontynuację” (zakup 149 zł znów do niej uprawnia, w 30 dniach).
3. Admin → Julia → „Historia salda”: każda zmiana ma wpis („Zakup”, „Zwrot”). ✅

4. **Zwrot za niewykorzystane:** Ola (lub nowe konto) kupuje pakiet, wybiera 1 podcast, admin umawia i odnotowuje 1 lekcję. Admin → karta → przy pakiecie „Zwrot za niewykorzystane: 400 zł (3 lekcji, 3 podcastów do wyboru)” (549 − 49 za podcast − 100 za lekcję, wg cen w Stripe) → zaznacz „potwierdzam” → przycisk. Stripe: zwrot częściowy na tę kwotę. Konto: wolne lekcje i wybory z pakietu zniknęły, wybrany podcast i odbyta lekcja zostają; drugiego zwrotu częściowego dla tego zakupu nie ma.
5. **Spór:** Stripe (Sandbox) → płatność kartą testową `4000 0000 0000 0259` (spór otwiera się sam). Admin dostaje e-mail „SPÓR płatności…”, w karcie przy zakupie „SPÓR otwarty”. Przegrany spór (w Sandboxie: odpowiedz dowodem `losing_evidence`) cofa dostęp jak pełny zwrot.

Po tym rozdziale Julia ma: TEST 3, podcast z pakietu, prezent z rozdz. 2, saldo 5 lekcji (1 + 4).

✔ Testy z CLAUDE.md: podwójne wysłanie eventu nie dubluje dostępu; `charge.refunded` cofa dostęp lub saldo; ponowne wejście na stronę sukcesu niczego nie nadaje.

---

## 4. Flow 3: słuchanie z ćwiczeniami (Julia)

1. Otwórz podcast z prezentu (TEST 5) albo TEST 3: **Słuchaj**.
2. Player:
   - **Odtwórz / Pauza**, **−5 s**.
   - Przeciągnij po fali dźwięku, żeby zaznaczyć fragment → **Zapętl fragment**: ten kawałek gra w kółko. **Usuń zaznaczenie** kończy pętlę.
   - **Prędkość:** 0,75× i 1×.
   - **Shadowing (pauza na powtórzenie na głos)**: przy zaznaczonym fragmencie po każdym odtworzeniu jest pauza ok. 1,2 × długość fragmentu, potem fragment gra od początku.
   - **Spis treści**: kliknięcie przewija player.
   - Nie ma przycisku pobierania (także w menu prawego przycisku na odtwarzaczu).
3. **Odpowiedzi nie ma w źródle strony:** przed wysłaniem ćwiczeń otwórz źródło strony (Cmd+Opt+U) i wyszukaj odpowiedź (np. `coffee`). Nie ma jej.
4. Rozwiąż ćwiczenia (jedno celowo źle) → **Sprawdź odpowiedzi**. Widzisz „Wynik: X z 3.”, przy każdym ćwiczeniu „Dobrze!” albo „Nie tym razem.”, poprawną odpowiedź i wyjaśnienie. **Spróbuj jeszcze raz** pozwala rozwiązać ćwiczenia od nowa.
5. **Wznowienie:** odtwórz do ok. 0:20, daj **Pauza**, zamknij kartę. Otwórz podcast ponownie: player startuje od zapisanej pozycji. Zamknięcie karty w trakcie odtwarzania też zapisuje pozycję.
6. **Podpisany URL wygasa:** w narzędziach przeglądarki (Network) skopiuj adres nagrania (`/api/audio/stream?...`). Otwarty od razu działa; po **10 minutach** ten sam adres zwraca błąd. Player sam pobiera nowy adres przy ponownym otwarciu strony.
7. **Najwyżej 2 urządzenia:** zaloguj Julię w trzech miejscach po kolei (np. Safari, Chrome, okno prywatne Chrome). Po trzecim logowaniu odśwież pierwsze: jest wylogowane. Drugie i trzecie działają.

✔ Testy z CLAUDE.md: podpisany URL wygasa; trzecie urządzenie wylogowuje pierwsze; odpowiedzi niewidoczne w źródle przed wysłaniem.

---

## 5. Flow 4: polecenia

### 5.1. Link polecający (Julia)
1. „Moje konto” → **Poleć Jagadam znajomym i zdobądź darmową lekcję**.
2. Widzisz link `https://jagadam.pavulon-cool.workers.dev/?kod=JULIA321`, przyciski **Kopiuj link** i **Udostępnij** (Udostępnij otwiera systemowe menu udostępniania tam, gdzie przeglądarka je ma, np. Safari).
3. Skopiuj link.

### 5.2. Magda zakłada konto z linku i kupuje
1. Nowe okno prywatne → wklej link → wejdź na **Załóż konto** → załóż konto `magda@neoneon.online` (hasło z `.test-accounts`) → potwierdź e-mail.
2. Admin → **Polecenia**: wiersz Julia → Magda, status „Bez nagrody (okno do {data})”.
3. Magda kupuje **Podcast z lekcją – 149 zł** (dowolny podcast). Nagrody jeszcze nie ma (sam zakup 149 zł nie wystarcza).
4. Magda kupuje **Kontynuację** (400 zł) z „Moje konto”.
5. Julia dostaje e-mail z **kodem nagrody** (`FREE-JULIA-…`). Admin → Polecenia: „Wydany, niewykorzystany”.

### 5.3. Julia realizuje kod
1. Julia → **Poleć** → „Masz kod z e-maila? Wpisz go tutaj” → wklej kod → **Wykorzystaj kod**.
2. „Gotowe: do Twojego salda dodaliśmy 1 lekcję”. Saldo Julii +1; w „Historia salda” wpis „Nagroda za polecenie”. Na kontakt@ przychodzi powiadomienie o wykorzystanym kodzie.
3. Wpisz ten sam kod drugi raz: „Ten kod został już wykorzystany.”
4. Magda kupuje jeszcze jeden podcast (49 zł) albo pakiet. **Drugiej nagrody nie ma** (jedna polecona osoba = jedna nagroda).

### 5.4. Zwrot unieważnia niewykorzystany kod (Ola)
1. Ola zakłada konto z linku Julii (`ola@neoneon.online`) i kupuje **pakiet 549 zł**.
2. Julia dostaje drugi kod. **Nie realizuj go.**
3. Stripe → zwróć płatność Oli.
4. Admin → Polecenia: „Unieważniony (zwrot)”. Julia próbuje wpisać kod: „Ten kod został unieważniony, bo płatność poleconej osoby została zwrócona.”

### 5.5. Zakup po 31 dniach nie daje nagrody (Ewa)
1. Ewa zakłada konto z linku Julii (`ewa@neoneon.online`) i potwierdza e-mail.
2. Cofnij datę polecenia Ewy o 31 dni (albo poproś o to Claude):
   ```bash
   npx wrangler d1 execute jagadam-db --remote --command "UPDATE users SET referredAt = strftime('%Y-%m-%dT%H:%M:%fZ','now','-31 days') WHERE email = 'ewa@neoneon.online'"
   ```
3. Ewa kupuje **pakiet 549 zł**. Julia nie dostaje kodu; Admin → Polecenia: „Bez nagrody (okno minęło)”.

✔ Testy z CLAUDE.md: zakup po 31 dniach bez nagrody; drugi zakup Magdy bez drugiej nagrody; ponowne użycie kodu odrzucone; zwrot unieważnia niewykorzystany kod.

---

## 6. Umawianie lekcji (Julia i Admin)

1. Julia → „Moje konto” → „Lekcje”: pole „Kiedy Ci pasuje?” → wpisz propozycje → **Umów lekcję**. Komunikat „Wysłane…”; na kontakt@ przychodzi prośba (odpowiedź „Odpowiedz” trafia do Julii).
2. Admin → **Panel**: prośba jest w „Prośby czekające na termin”. Otwórz Julię → „Umawianie lekcji” → przy prośbie wpisz „Spotkanie 50 min” (np. jutro 18:00) i opcjonalnie „Spotkanie 30 min” → **Umów**.
3. Julia widzi w „Umówione lekcje” obie daty (czas warszawski); jeśli nie wpisałeś 30 min: „drugie spotkanie (30 min): termin ustalimy”.
4. Admin: **Zmień termin** (dopisz 30 min), potem **Odbyta (zużyj lekcję)**. Saldo Julii: wykorzystane +1; wpis „Odbyta lekcja” w historii.
5. Admin: „Umów lekcję bez prośby kursanta” → umów drugą, potem **Anuluj termin**: lekcja wraca do puli (zgodnie z obecną zasadą; docelowe zasady anulowania są w „Kwestie otwarte” w CLAUDE.md).
6. Spróbuj umówić więcej lekcji niż jest w saldzie: system nie pozwala.

---

## 7. Flow 5: oferta „Podcasty i lekcje specjalnie dla Ciebie” (Prospekt)

### 7.1. Zapytanie
1. Prospekt (zalogowany albo nie) → **Specjalnie dla Ciebie**.
2. Wypełnij: imię, `prospekt@neoneon.online`, cel nauki, branża, poziom, liczba podcastów 2, liczba lekcji 1; zaznacz zgodę dotyczącą polityki prywatności; Turnstile → **Wyślij zapytanie**.
3. „Dziękuję! Zapytanie dotarło…”. E-maile: potwierdzenie na prospekt@, powiadomienie o nowym zapytaniu na kontakt@ (z linkiem do panelu).

### 7.2. Oferta
1. Admin → **Zapytania** → otwórz zapytanie (status „Nowe”).
2. „Nowa oferta”: cena np. 399 zł, lekcje 1, „Podcasty do przygotowania” 1, z biblioteki wybierz np. TEST 4, wiadomość do prospekta → **Utwórz i wyślij ofertę**.
3. Prospekt dostaje e-mail z linkiem `/oferta/<token>`; status zapytania „Oferta wysłana”.

### 7.3. Płatność
1. Prospekt otwiera link. Jeśli nie jest zalogowany: komunikat, że zakupy są przypisane do konta → logowanie → powrót na ofertę.
2. „Twoja oferta” pokazuje pozycje i cenę → zgoda → płatność kartą.
3. Admin → Zapytania: „Opłacone”; Admin → Prospekt: zakup „Oferta indywidualna”, saldo +1 lekcja, dostęp do TEST 4.
4. Otwórz link oferty jeszcze raz: „Ta oferta jest już opłacona.”

### 7.4. Konto po opłaceniu (Etap 6)
1. Prospekt → „Moje konto”: sekcja **„Twoje zamówienia specjalnie dla Ciebie”** z datą płatności, „Lekcje w zamówieniu: 1…” i „Podcasty przygotowywane dla Ciebie: gotowe 0 z 1”.
2. Na dole tylko link **Dokup podcasty lub lekcje** prowadzący do osobnej sekcji „Dokup”. Nigdzie nie ma przycisku zapłaty za to, co Prospekt już ma.
3. Admin → zapytanie → „Przypisz do zakupu” → wybierz „TEST — podcast na zamówienie” → zatwierdź. Prospekt dostaje e-mail; na koncie „gotowe 1 z 1” i podcast z odznaką „na zamówienie”. W katalogu dla innych osób tego podcastu nie ma.
4. Błędny link: otwórz `…/konto?error=INVALID_TOKEN`. Zamiast surowego kodu widzisz tekst „Link potwierdzający adres e-mail jest nieprawidłowy albo wygasł…”.

✔ Test z CLAUDE.md: pełna ścieżka od formularza do opłaconej oferty i nadanego dostępu; Prospekt widzi, co kupił i co jest w przygotowaniu, i nie jest prowadzony do ponownej płatności.

---

## 8. Teksty w Sanity

1. Studio → **Teksty stron** → „Strona główna” → zmień „Tytuł strony (nagłówek H1)” → **Publish**.
2. Po maksymalnie 60 sekundach odśwież stronę główną: nowy tekst jest widoczny. Przywróć poprzedni.
3. Studio → zakładka **Podgląd**: strona otwiera się w podglądzie; kliknięcie w tekst przenosi do jego pola; szkic widać przed publikacją. „Wyjdź z podglądu” kończy tryb podglądu.

---

## 9. Działanie w tle

| Co | Kiedy | Jak sprawdzić |
|---|---|---|
| Kopia bazy D1 → R2 | co poniedziałek 03:00 UTC | Cloudflare → R2 → `jagadam-backups` → `d1/RRRR-MM-DD.sql`. Pierwsza kopia: 7 grudnia 2026. Kopie starsze niż 12 tygodni są kasowane. Dodatkowo D1 Time Travel trzyma 7 dni. |
| Usuwanie kont bez logowania przez 12 miesięcy | codziennie 03:30 UTC | Logi Workera: wpis `[cron] retention { deleted: N }`. Konto admina nigdy nie jest usuwane; leady zostają. |
| Cloudflare Web Analytics | stale | Włącza się po podaniu tokenu (niżej). |

**Odtworzenie bazy z kopii** (do nowej, pustej bazy):

```bash
npx wrangler r2 object get jagadam-backups/d1/2026-12-07.sql --remote --file kopia.sql
```

```bash
npx wrangler d1 execute <nowa-baza> --remote --file kopia.sql
```

**Web Analytics:** Cloudflare → Web Analytics → **Add a site** → nazwa hosta `jagadam.pavulon-cool.workers.dev` → skopiuj token z fragmentu JS i przekaż go Claude (token jest publiczny). Trafi do `CF_ANALYTICS_TOKEN` w `wrangler.jsonc`; po wdrożeniu odwiedziny pojawią się w panelu Web Analytics. Analityka nie używa cookies ani Google.

---

## 10. Lista kontrolna

| # | Test | Rozdz. | OK / uwagi |
|---|---|---|---|
| 1 | Demo gra bez konta, spis treści przewija | 1 | |
| 2 | Niezalogowany `/api/audio/podcast-test-paid` → 401 | 1 | |
| 3 | Rejestracja: Turnstile, wymagany regulamin i polityka, zgoda marketingowa niezaznaczona | 1 | |
| 4 | E-mail potwierdzający dochodzi, link aktywuje konto | 1 | |
| 5 | Wersje regulaminu i polityki zapisane przy koncie | 1 | |
| 6 | Admin: podcast z Studio, upload audio, 3 ćwiczenia, kolejność | 2 | |
| 7 | Julia nie ma dostępu bez zakupu/prezentu; prezent nadaje, „odbierz” cofa | 2 | |
| 8 | Zakup 49 zł kartą, e-mail do kursanta i do kontakt@ | 3.1 | |
| 9 | Odświeżenie strony sukcesu niczego nie nadaje | 3.1 | |
| 10 | Zakup 149 zł BLIK (płatność asynchroniczna) | 3.2 | |
| 11 | Kontynuacja 400 zł P24; drugi raz niedostępna | 3.3 | |
| 12 | Pakiet 549 zł; wybory podcastów po zakupie | 3.4 | |
| 13 | Katalog: „Twoje podcasty” + osobne „Dokup” | 3.5 | |
| 13a | „Podcast z lekcją” dla posiadanego podcastu niemożliwy | 3.5 | |
| 13b | Rejestracja wymaga poziomu; zmiana poziomu kasuje potwierdzenie | 1, 3.5a | |
| 13c | Pakiet niedostępny bez poziomu i przy za małej liczbie podcastów z poziomu | 3.5a | |
| 13d | Daty ważności na stronie zakupu, w koncie i w panelu; przepadek z crona | 3.5a | |
| 14 | Customer Portal | 3.6 | |
| 15 | Ponowne wysłanie zdarzenia webhooka nie dubluje | 3.7 | |
| 16 | Zwrot cofa dostęp / saldo / wybory; Kontynuacja znów dostępna | 3.8 | |
| 16a | Zwrot za niewykorzystane: kwota, zwrot częściowy w Stripe, zabrane tylko niewykorzystane | 3.8 | |
| 16b | Spór: e-mail do admina, znacznik; przegrany cofa dostęp | 3.8 | |
| 17 | Player: pętla, 0,75×, shadowing, spis treści, brak pobierania | 4 | |
| 18 | Odpowiedzi niewidoczne w źródle przed wysłaniem; wynik i wyjaśnienia po | 4 | |
| 19 | Wznowienie od zapisanej pozycji | 4 | |
| 20 | Podpisany URL wygasa po 10 min | 4 | |
| 21 | Trzecie logowanie wylogowuje pierwsze urządzenie | 4 | |
| 22 | Link polecający, kopiuj/udostępnij | 5.1 | |
| 23 | 149 + Kontynuacja Magdy → e-mail z kodem do Julii | 5.2 | |
| 24 | Kod dodaje 1 lekcję; ponowne użycie odrzucone | 5.3 | |
| 25 | Drugi zakup Magdy bez drugiej nagrody | 5.3 | |
| 26 | Zwrot unieważnia niewykorzystany kod | 5.4 | |
| 27 | Zakup po 31 dniach bez nagrody | 5.5 | |
| 28 | Admin: lista poleceń z płatnościami, kodami i statusami | 5 | |
| 29 | Prośba o termin → umówienie 50'+30' → odbyta zużywa saldo | 6 | |
| 30 | Zapytanie: Turnstile, e-maile do prospekta i kontakt@ | 7.1 | |
| 31 | Oferta → e-mail z linkiem → płatność wymaga konta | 7.2–7.3 | |
| 32 | Oferty nie da się opłacić drugi raz | 7.3 | |
| 33 | Konto po ofercie: zamówienie, „gotowe X z Y”, brak zachęt do ponownej płatności | 7.4 | |
| 34 | Przypisanie podcastu na zamówienie + e-mail | 7.4 | |
| 35 | Kody błędów Better Auth zamienione na teksty | 7.4 | |
| 36 | Zmiana tekstu w Sanity widoczna na stronie; Podgląd | 8 | |
| 37 | Kopia bazy w R2 (po pierwszym poniedziałku) | 9 | |

---

## 11. Znane ograniczenia i rzeczy przed startem

- **Domena:** aplikacja działa na `jagadam.pavulon-cool.workers.dev`. Podpięcie `jagadam.online` (oraz zmiana `BETTER_AUTH_URL`, adresu webhooka Stripe, CORS i Presentation w Sanity) jest po tym teście.
- **Płatności prawdziwe:** włączamy po teście (klucze live, ceny live, nowy webhook).
- **Do usunięcia przed startem:** podcasty „TEST — …” (TEST, TEST 2–4, TEST 5 i „TEST — podcast na zamówienie”) w Sanity i ich ćwiczenia w D1, konta testowe `@neoneon.online`.
- **Treść regulaminu i polityki prywatności:** dostarcza właściciel; system tylko je wersjonuje.
- **Etap 7 przed testem:** `npm run studio:deploy` (pola tekstów), wgranie `scripts/copy-0012.json`, migracja `0012` lokalnie i zdalnie (`npm run db:migrate:local`, potem `--remote`), w Stripe Dashboard zdarzenia `charge.dispute.created` i `charge.dispute.closed` przy endpoincie webhooka.
- **Kalendarz:** Etap 8 (CLAUDE.md). Do tego czasu terminy wpisuje admin.
- **Anulowanie lekcji:** dziś „Anuluj termin” zawsze zwraca lekcję. Zasady 24 h do ustalenia (CLAUDE.md, rozdz. 10).
- **Poza prototypem:** wielu lektorów, język ukraiński, faktury i KSeF, newsletter, praca nad wyglądem (CLAUDE.md, rozdz. 9).
