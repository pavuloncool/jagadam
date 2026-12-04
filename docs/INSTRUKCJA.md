# Jagadam: instrukcja użytkownika i scenariusz testu MVP

Ta instrukcja prowadzi przez wszystkie przepływy z `CLAUDE.md` (Flow 1–5, panel admina, Etapy 6–9: konto, zwroty, kalendarz z rezerwacją przy zakupie, koszyk) oraz przez rzeczy działające w tle. Każdy rozdział to kilka kroków i lista tego, co masz zobaczyć. Na końcu jest lista kontrolna do odhaczenia.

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
| Julia (ambasadorka) | julia@neoneon.online      | **gotowe**: e-mail potwierdzony, kod `JULIA321`, poziom A2, demo + prezent z rozdz. 2, bez zakupów |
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

Rozdziały tworzą jedną historię i najlepiej iść po kolei: Prospekt poznaje stronę → Admin dodaje podcast i ustawia kalendarz → Julia kupuje (z rezerwacją terminów) i słucha → Julia poleca Magdę → lekcje po zakupie → Prospekt zamawia ofertę indywidualną. Całość zajmuje około 2,5 godziny.

---

## 1. Flow 1: demo, rejestracja, potwierdzenie e-maila ✅ 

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

Testy z CLAUDE.md: e-mail dochodzi; wersja regulaminu zapisana; nieuwierzytelniony `/api/audio/<płatny>` zwraca 401.

---

## 2. Panel admina: nowy podcast z ćwiczeniami ✅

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

Test z CLAUDE.md: admin dodaje podcast z trzema ćwiczeniami; Julia go nie widzi, dopóki nie kupi lub nie dostanie prezentu. 

---

## 3. Kalendarz i zakupy (Admin, Julia)

### 3.0. Kalendarz: przygotowanie (Admin) ✅
1. Prywatny adres iCal kalendarza Google: Google Calendar → ustawienia kalendarza → „Integracja kalendarza” → **Tajny adres w formacie iCal** → skopiuj do schowka i poproś Claude o zapisanie sekretu `GOOGLE_CALENDAR_ICS_URL` (skrypt ze schowka; adres nie trafia do repo ani do logów). Kolejne kalendarze (także z innego konta Google, np. osobisty „pawel”) to sekrety `GOOGLE_CALENDAR_ICS_URL_2` i `GOOGLE_CALENDAR_ICS_URL_3`: adres bierzesz z ustawień tego kalendarza na jego koncie. Termin blokuje wydarzenie „Zajęty” z dowolnego z nich; błąd pobrania któregokolwiek blokuje rezerwacje. Wydarzenia całodniowe Google domyślnie oznacza jako „Wolny”, więc nie blokują dnia.
2. Admin → **Kalendarz**: na górze „Kalendarz Google: zajętość pobrana.” (bez sekretu: „nie jest podłączony”, a na produkcji rezerwacje są zablokowane).
3. **Godziny pracy:** dodaj przedziały na dni tygodnia (np. pon–pt 9:00–20:00). Bez nich kursanci nie zobaczą terminów.
4. **Ustawienia:** krok siatki 30 min, przerwa 40 min, najwyżej 6 lekcji dziennie, wyprzedzenie 48 h (wartości startowe; zmieniasz w panelu).
5. **Wyjątek:** dodaj np. jutrzejszy dzień 0:00–24:00 („urlop”). W tym dniu nie ma terminów. Usuń wyjątek.
6. **Wydarzenie w Google blokuje termin:** w Kalendarzu Google dodaj wydarzenie za 3 dni, 12:00–13:00. Po maks. 5 minutach na stronie zakupu (3.2) w tym dniu nie ma terminów od 11:00 do 13:30 (lekcja 50' + przerwa 40' przed i po wydarzeniu).

### 3.1. Podcast 49 zł (karta) ✅
Przy każdym zakupie na stronie „Podsumowanie zamówienia” zaznaczasz zgodę (dla podcastu: na dostarczenie treści cyfrowej przed upływem 14 dni i utratę prawa odstąpienia; dla produktów z lekcjami dodatkowo żądanie rozpoczęcia lekcji przed upływem terminu i zasady odstąpienia od lekcji). Bez zgody: „Zaznacz zgodę…”.
1. Julia → **Podcasty** → przy „TEST 2” **Kup podcast – 49 zł** → zgoda → karta `4242…`.
2. Strona sukcesu: „Płatność przyjęta…”. Podcast jest w „Moje konto”.
3. E-mail z potwierdzeniem na julia@ zawiera treść zgody i jej datę; na kontakt@ „Nowy zakup”.
4. **Odśwież stronę sukcesu** kilka razy: w panelu nadal **jeden** zakup. 

### 3.2. Podcast + lekcja 129 zł z rezerwacją (BLIK) ✅
1. Przy „TEST 3” **Podcast z lekcją – 129 zł**. Krok 2: lista wolnych terminów (czas polski) w oknie 12 tygodni, najwcześniej 48 h od teraz. Zaznacz 1 termin → **Dalej**. 💡 Rozważyć w kwestii UI: kalendarz po kliknięciu na godzinę w danym dniu powinien zwijać listę wszystkich dostępnych godzin, pozostawiając na ekranie tylko tę wybraną i przycisk Dalej i Zmień – to ułatwi nawigację.💡
2. Podsumowanie: podcast, termin, zasady lekcji (12 h), zgoda → BLIK `123456`.
3. **Trzymanie 30 min:** zanim zapłacisz, w drugim oknie (jako Prospekt, konto z rozdz. 1) otwórz zakup i sprawdź: wybrany termin i sąsiednie (z przerwą 40 min) są niedostępne. Po lekcji o 15:30 najbliższy wolny termin to 17:00.
4. Po płatności (Etap 11, bez akceptacji): termin od razu umówiony; Admin dostaje e-mail o nowej rezerwacji; Julia widzi termin w „Twoje terminy”. Jeśli w kalendarzu Google w międzyczasie pojawiło się wydarzenie w tym czasie, lekcja zostaje odwołana przez lektora (6a.4).

### 3.3. Pakiet 4 lekcji 490 zł (Przelewy24) i pakiet 8 lekcji 940 zł (Klarna) ✅
1. Julia musi mieć ustawiony poziom (3.5a). **Kup pakiet – 490 zł** → krok 1: zaznacz 4 podcasty (najpierw z jej poziomu) → krok 2: zaznacz od 1 do 4 terminów w ciągu 12 tygodni (reszta trafia do „Saldo lekcji”) → podsumowanie z checkboxem „wybiorę pozostałe terminy spośród dostępnych” → Przelewy24.
2. **Tylko godziny niekolidujące:** po zaznaczeniu terminu (np. 10:00) godziny za blisko niego (9:00, 9:30, 10:30, 11:00) znikają; najbliższa widoczna to 11:30. Odznaczenie przywraca je. Po zaznaczeniu tylu lekcji w jednym dniu, ile wynosi limit dzienny, pozostałe godziny tego dnia znikają. To samo po przejściu do innego tygodnia i z powrotem. (Komunikat „Wybrane terminy są za blisko siebie…” pojawia się już tylko przy ręcznie sklejonym adresie.)
3. Po płatności: 4 podcasty w „Moje konto”, saldo +4, wybrane terminy umówione; jeśli wybrano mniej niż 4, Admin dostaje e-mail z liczbą lekcji bez terminu.
4. Pakiet 8 (940 zł): to samo z 8 podcastami i 8 terminami w oknie **12 tygodni**. ⛔️ nie testowałem z braku lekcji ⛔️

### 3.4. Porzucona płatność i wyścig (akceptacji od Etapu 11 nie ma) ✅
1–2. (Etap 11) Akceptacji i odrzucania rezerwacji nie ma; zamiast tego odwołanie przez lektora, 6a.4.
3. **Porzucona płatność:** wybierz termin, przejdź do Stripe i zamknij kartę. Po 30 min (wygaśnięcie sesji) termin znów jest wolny.
4. **Wyścig:** Julia i Prospekt (konto z rozdz. 1; Magdy jeszcze nie ma) w dwóch oknach wybierają ten sam termin i klikają „Przejdź do płatności” prawie naraz: jedna osoba trafia do Stripe, druga wraca do wyboru z komunikatem „Któryś z wybranych terminów właśnie się zajął”. Nie płać: zamknij kartę Stripe, termin zwolni się po 30 min (jak w p. 3).

### 3.5. Katalog po zakupach i koszyk ✅
1. **Podcasty**: najpierw „Twoje podcasty” tylko z **Słuchaj**, niżej „Dokup” z pakietami 4 i 8 i wyłącznie podcastami, których Julia nie ma. Podcastu, który ma, nie da się kupić także jako „Podcast z lekcją” (`/zakup/podcast_lesson?podcast=<posiadany>` → komunikat „Masz już ten podcast”).
2. **Koszyk:** przy 3 podcastach **Do koszyka** → u góry „Koszyk: 3 podcastów…” → `/koszyk`: „3 × 49 zł = 147 zł”, „Rabat za ilość: 9,73% (−14,31 zł)”, „Do zapłaty: 132,69 zł (44,23 zł za podcast)”. Usuń jeden: 2 podcasty = 92,44 zł. Wzór: rabat(n) = 20% × (1 − e^(−(n−1)/3)); 4 szt. 171,22 zł, 8 szt. 321,20 zł.
3. Zapłać kartą: kwota w Stripe równa tej z koszyka; po płatności wszystkie podcasty na koncie, koszyk pusty.

### 3.5a. Poziom: „Zgłoś się do nas” i dostępność pakietu ✅
1. **Konto bez poziomu („Zgłoś się do nas”).** Nowy adres (np. `prospekt+poziom@…`) → **Załóż konto** → w polu poziomu ostatnia opcja „Zgłoś się do nas – wspólnie ustalimy poziom Twojej znajomości angielskiego.”; pod polem pojawia się „Po rejestracji w „Moje konto” wyślesz nam krótkie zgłoszenie…”. Potwierdź e-mail i zaloguj się.
   - **Moje konto** → wyróżniona sekcja „Twój poziom”: „Nie podano jeszcze poziomu. Bez niego nie kupisz podcastów ani lekcji.” i formularz „Ustalmy Twój poziom” (wiadomość, telefon, „Jak się z Tobą skontaktować?”: E-mailem / Telefonicznie, checkbox polityki prywatności, niezaznaczony checkbox zgody marketingowej). Listy poziomów nie ma: konto bez poziomu sam poziomu nie ustawia (ustala go lektor); lista z **Zapisz poziom** jest tylko na kontach z poziomem.
   - **Podcasty** → **Kup podcast**: zamiast płatności „Zakupy będą dostępne, gdy ustalimy Twój poziom.” i link **Ustaw poziom**. To samo w koszyku i na stronie oferty. Demo gra normalnie.
   - Wypełnij formularz → **Wyślij zgłoszenie** → „Dziękujemy. Zgłoszenie wysłane, odezwiemy się wkrótce.”; formularz znika, zostaje „Zgłoszenie wysłane {data}. Odezwiemy się i wspólnie ustalimy Twój poziom.” Kursant dostaje e-mail „Dostaliśmy Twoje zgłoszenie – ustalimy Twój poziom”, `kontakt@` e-mail „Prośba o ustalenie poziomu: {imię}” (odpowiedź trafia do kursanta). Zgoda marketingowa zapisuje się tylko po zaznaczeniu (Admin → karta kursanta).
   - Admin → **Panel**: „Zgłoszenia ustalenia poziomu: 1” → **Zapytania**: wiersz „Ustalenie poziomu” → karta kursanta, sekcja „Poziom”: „Brak poziomu” i ramka „Prośba o ustalenie poziomu z {data}” (kontakt, telefon, wiadomość). Wybierz poziom → **Zapisz i potwierdź** → „Poziom potwierdzony.”; zgłoszenie w „Zapytaniach” ma status zamknięte.
   - Kursant: „Moje konto” → poziom „potwierdzony przez lektora”; zakupy działają.
2. Pakiet 4 (8) jest w sprzedaży tylko, gdy na poziomie kursanta są co najmniej 4 (8) wystawione podcasty, których jeszcze nie ma; inaczej „Na poziomie B1 jest teraz X podcastów, których jeszcze nie masz, a do pakietu potrzeba 4 do wyboru…”. Admin → **Panel** → „Podcasty wg poziomu” pokazuje, gdzie nagrać kolejne.
3. Admin → **Użytkownicy** → Julia → „Poziom” → **Zapisz i potwierdź** → „Poziom potwierdzony.”; w „Moje konto” Julii „potwierdzony przez lektora” z datą. Zmiana poziomu przez Julię (**Zapisz poziom**) kasuje potwierdzenie: znowu „zadeklarowany przez Ciebie”.

### 3.6. Customer Portal ✅
„Moje konto” → **Płatności (Stripe)**: historia płatności Julii.

### 3.7. Podwójne zdarzenie webhooka ✅
Stripe → Workbench → Webhooks → endpoint → **Event deliveries** → zdarzenie `checkout.session.completed` Julii → **Resend**: odpowiedź `"result": "duplicate"`; w panelu nic się nie zmienia.

### 3.8. Zwroty ✅

Są dwa rodzaje zwrotu. Którego użyć, zależy od tego, **kto chce zwrotu i dlaczego**:

| | Odstąpienie od umowy (14 dni) | Zwrot z mojej winy |
|---|---|---|
| Kiedy | Kursant się rozmyślił (prawo konsumenta) | Ty zawiniłeś: odwołana lekcja, coś nie zadziałało |
| Kto klika | **Kursant sam** w „Moje konto” (admin też może w panelu) | Tylko admin w panelu |
| Termin | 14 dni od zakupu | Zawsze |
| Kwota | Liczy system, nie da się jej zmienić | Wpisujesz sam: od 1 zł do „do zwrotu zostało” |
| Lekcje | Nieodbyte zawsze zabrane, ich terminy anulowane | Zabierasz albo zostawiasz jako rekompensatę |
| Podcasty | Zostają u kursanta | Zostają u kursanta |

**Skąd kwota odstąpienia (przykład: pakiet 4 za 490 zł, żadna lekcja się nie odbyła):**
1. Wartość jednej lekcji = „Podcast + lekcja” 129 zł − podcast 49 zł = **80 zł**.
2. Wartość katalogowa pakietu = 4 × 129 zł = **516 zł** (tyle kosztowałoby to wszystko kupione osobno).
3. Nieodbyte lekcje = 4 × 80 zł = 320 zł, czyli 62% wartości katalogowej.
4. Zwrot = 62% z tego, co kursant zapłacił: 490 zł × 320 ÷ 516 = **303,88 zł**.
5. Reszta (186,12 zł) to zapłata za podcasty. Kursant dostał je przy zakupie i zgodził się na natychmiastowe dostarczenie, więc prawo odstąpienia od nich wygasło. Zostają na jego koncie.

Pakiet 8 za 940 zł: 940 × 640 ÷ 1032 = 582,95 zł. Lekcja, która przepadła (nieobecność, anulowanie < 12 h), liczy się jak odbyta. Odstąpić nie można od zakupów samych podcastów (podcast, koszyk) ani od ofert indywidualnych (tam tylko „Zwrot z mojej winy”).

#### Kursant sam odstępuje od umowy (Magda)
1. „Moje konto” → „Twoje podcasty”: przy podcaście z zakupu z lekcjami (w 14 dni) w tym samym wierszu co **Słuchaj i ćwicz → · Dokup lekcję do tego podcastu** jest link **Odstąp od umowy**. Pakiet ma ten link przy każdym swoim podcaście. To samo w katalogu `/podcasty` → „Twoje podcasty”. Stary zakup bez żadnego podcastu ma link w sekcji „Lekcje”.
2. **Krok 1, „Od których lekcji odstępujesz?”:** lista nieodbytych lekcji z tego zakupu (termin · podcast) i ewentualnie liczba lekcji bez terminu. Zaznaczona jest tylko lekcja do podcastu, przy którym kliknięto link. Można dozaznaczyć inne albo odznaczyć. Pod listą: „Za każdą lekcję zwracamy …” (pakiet 4 za 490 zł: 75,97 zł) → **Dalej**.
3. **Krok 2, podsumowanie:** „Odstępujesz od N z M nieodbytych lekcji”, terminy do anulowania, „Pozostałe lekcje (…) i ich terminy zostają bez zmian”, podcasty zostają, kwota z wyliczeniem (pakiet 4, jedna lekcja: 490 × 80 ÷ 516 = 75,97 zł). **← Zmień wybór lekcji** wraca do kroku 1.
4. Zaznacz potwierdzenie → **Potwierdź odstąpienie od umowy** → „Moje konto” z komunikatem „Odstąpienie od umowy przyjęte…”.
5. Sprawdź:
   - Stripe → płatność: zwrot częściowy z metadanymi `kind: withdrawal`, `by: student`, `lessons`, `bookings` (numery anulowanych rezerwacji);
   - anulowane są **tylko wybrane** terminy, pozostałe zostają; saldo mniejsze o liczbę wybranych lekcji; podcasty dalej do słuchania;
   - Magda dostaje e-mail „Zwrot za nieodbyte lekcje” z datą i godziną odstąpienia; `kontakt@` dostaje „Odstąpienie od umowy: Magda” (informacja, nic do zrobienia);
   - przy pozostałych podcastach pakietu link **Odstąp od umowy** nadal jest (do końca 14 dni); po odstąpieniu od wszystkich lekcji znika, a wejście na adres strony daje „Od tego zakupu nie można już odstąpić…”.

#### Zwroty w panelu admina (Admin → Użytkownicy → kursant → „Zakupy” → „Zwrot”)
Po rozwinięciu „Zwrot (do zwrotu zostało X zł)” są **dwa osobne formularze**, każdy z własnym polem „potwierdzam”. Zaznaczasz to, które stoi przy przycisku, którego używasz. X = zapłacone minus już zwrócone; więcej nie da się oddać.
1. **Odstąpienie (14 dni, do …): zwróć … i zabierz nieodbyte lekcje.** Działa jak przycisk kursanta. Przydaje się, gdy kursant poprosi o odstąpienie mailem. Po 14 dniach od zakupu przycisku nie ma.
2. **Zwrot z mojej winy:** wpisz kwotę (formularz podpowiada kwotę z wyliczenia), wybierz „zabierz nieodbyte lekcje” albo „zostaw nieodbyte lekcje jako rekompensatę”, zaznacz „potwierdzam” pod spodem → **Zwróć z mojej winy**. Kwotę ponad limit odrzuci serwer („Kwota zwrotu musi być…”). Kursant dostaje e-mail „Zwrot pieniędzy”.
3. **Pełny zwrot w Stripe Dashboard** (Refund całości, poza panelem): webhook cofa cały zakup, czyli podcasty, lekcje i terminy; status „zwrócony”.
4. **Spór:** płatność kartą `4000 0000 0000 0259` → e-mail „SPÓR…” do admin@, w karcie „SPÓR otwarty”, bez przycisków zwrotu (także bez „Odstąp od umowy” u kursanta); przegrany spór cofa zakup.
5. „Historia salda”: każda zmiana ma wpis (zakup, zwrot, przepadła, odbyta).

✔ Testy: podwójne zdarzenie nie dubluje; zwroty cofają dostęp lub saldo; strona sukcesu niczego nie nadaje; zakup pakietu 4 = 4 podcasty + 4 lekcje w 4 tygodniach, pakiet 8 = 8 + 8 w 8 tygodniach; porzucona płatność zwalnia terminy; z dwóch równoległych rezerwacji przechodzi jedna.

---

## 4. Flow 3: słuchanie z ćwiczeniami (Julia) ✅

1. Otwórz podcast z prezentu (TEST 5) albo TEST 3: **Słuchaj**.
2. Player:
   - **Odtwórz / Pauza**, **−5 s**.
   - **Przewijanie:** kliknij albo przeciągnij po fali dźwięku: czerwony kursor przeskakuje, część odtworzona jest niebieska (widać to też w ciemnym motywie). Kliknięcie w zaznaczony fragment też przewija.
   - **Zaznacz fragment** → przeciągnij po fali (brzegi fragmentu można potem przesuwać) → **Gotowe**: fala znów przewija. **Zapętl fragment**: ten kawałek gra w kółko. Przycisk **Usuń zaznaczenie** (obok przełączników) kończy pętlę.
   - **Prędkość:** 0,75× i 1×.
   - **Shadowing (pauza na powtórzenie na głos)**: przy zaznaczonym fragmencie po każdym odtworzeniu jest pauza ok. 1,2 × długość fragmentu, potem fragment gra od początku.
   - **Spis treści**: kliknięcie przewija player.
   - Nie ma przycisku pobierania (także w menu prawego przycisku na odtwarzaczu).
3. **Odpowiedzi nie ma w źródle strony:** przed wysłaniem ćwiczeń otwórz źródło strony (Cmd+Opt+U) i wyszukaj odpowiedź (np. `coffee`). Nie ma jej.
4. Rozwiąż ćwiczenia (jedno celowo źle) → **Sprawdź odpowiedzi**. Widzisz „Wynik: X z 3.”, przy każdym ćwiczeniu „Dobrze!” albo „Nie tym razem.”, poprawną odpowiedź i wyjaśnienie. **Spróbuj jeszcze raz** pozwala rozwiązać ćwiczenia od nowa.
5. **Wznowienie** (na TEST 3, nagranie 33 s; TEST 5 ma tylko 4 s): odtwórz do ok. 0:20, daj **Pauza**, zamknij kartę. Otwórz podcast ponownie: player startuje od zapisanej pozycji. Zamknięcie karty w trakcie odtwarzania też zapisuje pozycję. Nagranie dosłuchane do końca (ostatnie 5 s, przy krótkim nagraniu 10% długości) startuje od początku.
6. **Podpisany URL wygasa:** w narzędziach przeglądarki (Network) skopiuj adres nagrania (`/api/audio/stream?...`). Otwarty od razu działa; po **10 minutach** ten sam adres zwraca błąd. Player sam pobiera nowy adres przy ponownym otwarciu strony.
7. **Najwyżej 2 urządzenia:** zaloguj Julię w trzech miejscach po kolei (np. Safari, Chrome, okno prywatne Chrome). Po trzecim logowaniu odśwież pierwsze: jest wylogowane. Drugie i trzecie działają.

Testy z CLAUDE.md: podpisany URL wygasa; trzecie urządzenie wylogowuje pierwsze; odpowiedzi niewidoczne w źródle przed wysłaniem.

---

## 5. Flow 4: polecenia („Poleć znajomego. Gdy wyda u nas 300 zł, dostajesz 100 zł na kolejne zakupy.”)✅

### 5.1. Link polecający (Julia)
„Moje konto” → **Poleć Jagadam znajomym i dostań 100 zł…** → link `…/?kod=JULIA321`, **Kopiuj link** / **Udostępnij**. ✅

### 5.2. Magda wydaje 300 zł w 30 dni ✅
1. Magda zakłada konto z linku Julii i potwierdza e-mail magda.polecona@neoneon.online. Admin → **Polecenia**: Julia → Magda, „okno 30 dni trwa do {data}”.⛔️ To nie działa. Plus tekst '**Saldo lekcji: 3** · Zostało 4 z 4 lekcji (każda 50 min).' – co znaczy '3', czemu potem 'Zostało 4 z 4'
2. Magda kupuje pakiet 4 (490 zł) albo zakupy za łącznie ≥ 300 zł (liczą się wszystkie produkty, także oferta indywidualna, po zwrotach). Kolumna „Zapłacone w 30 dniach” rośnie.
3. **Kod wydaje cron po 30 dniach od rejestracji Magdy.** Test bez czekania: poproś Claude o cofnięcie `referredAt` Magdy o 31 dni i uruchomienie crona dziennego. Julia dostaje e-mail z kodem `JULIA-XXXX` na 100 zł (ważny 3 miesiące); kod widać w „Poleć” i w panelu („kod wydany”).

### 5.3. Julia używa kodu ✅
1. Julia kupuje cokolwiek: na stronie płatności checkbox „Użyj kodu za polecenie JULIA-XXXX: −100 zł…”. Stripe pokazuje rabat 100 zł; przy podcaście za 49 zł płatność wynosi 0 zł (bez karty, „Dokończ zamówienie”) i dostęp jest nadany.
2. Kod jest jednorazowy: w „Poleć” status „Wykorzystany”, checkbox znika. Kodu nie użyje inne konto (w Stripe przypisany do klienta Julii).

### 5.4. Brak kodu✅
1. **299 zł:** polecona osoba wydała mniej niż 300 zł w 30 dni → po 30 dniach „bez kodu (poniżej progu)”.
2. **Zwrot:** wydała 490 zł, ale zwrot obniżył sumę poniżej 300 zł przed upływem 30 dni → brak kodu.
3. **Zakup po 31 dniach** się nie liczy.
4. **Polecenie samego siebie:** panel pokazuje sygnały (ta sama karta, ten sam IP przy rejestracji, podobne imię). **Wstrzymaj kod** przed upływem 30 dni: kod nie zostanie wydany, dopóki nie zdejmiesz wstrzymania.

Testy: 300 zł w 30 dni → kod po 30 dniach; 299 zł → brak; zwrot poniżej 300 → brak; kod jednorazowy i tylko dla ambasadora.

---

## 6. Lekcje po zakupie (Julia i Admin)

1. **Zmiana terminu:** Julia → „Twoje terminy” → **Zmień termin** (najpóźniej 12 h przed lekcją, bez limitu zmian) → nowy termin w oknie zakupu → **Potwierdzam** → termin zmieniony od razu; Admin dostaje e-mail, Julia nowe zaproszenie `.ics`. ✅
2. **Anulowanie ≥ 12 h:** **Anuluj** → okno „Anulować lekcję …?” → **Potwierdzam** (sprawdź też „Nie, wróć”) → lekcja wraca do „Saldo lekcji”; Admin dostaje e-mail. Julia → **Umów lekcję** → nowy termin od razu umówiony.✅
3. **Anulowanie < 12 h:** przycisk „Anuluj (lekcja przepadnie)” → okno z ostrzeżeniem → **Potwierdzam** → lekcja przepada (historia salda: „Przepadła”), e-mail do Julii od razu.✅
4. **Nieobecność kursanta:** przygotowanie: Admin → karta Julii → „Umawianie lekcji” → wpisz termin **dzisiaj, o pełnej lub półgodzinie już za Tobą** (admin może wpisać termin z przeszłości), podcast Julii → zapisz. Potem **Nieobecność kursanta** jest w dwóch miejscach, tylko przy lekcji, która już się zaczęła (przed startem jest „Odwołaj” = odwołanie przez lektora): Admin → karta Julii → przy umówionej lekcji (obok „Odbyta” i „Odwołaj”) albo Admin → Kalendarz (obok „Lektor nieobecny”). Przycisk jest do rozliczenia lekcji (15 min po końcu). Klik → okno z ostrzeżeniem → **Potwierdzam** → lekcja przepada („Przepadła” w historii salda), e-mail do Julii od razu. ✅
5. **Odbyta:** rozlicza się sama 15 min po końcu lekcji (cron co 10 min; e-mail „Lekcja … rozliczona” z linkiem do zgłoszenia). Admin może też kliknąć **Odbyta** w karcie kursanta. Saldo: wykorzystane +1.✅
6. **Lekcje bez rezerwacji przy zakupie** (prezent admina, oferta indywidualna): Julia → **Umów lekcję** w oknie (prezent: 12 tygodni od otrzymania, oferta: okres z oferty); nieumówione po oknie przepadają (cron dzienny). Przy rezerwacji Julia wybiera **podcast z konta** (kupiony albo z prezentu, nie demo), którego dotyczy lekcja; bez takiego podcastu rezerwacja z puli jest niemożliwa (komunikat z linkiem do katalogu).✅
7. **Lekcja do posiadanego podcastu (80 zł):** Julia (ma podcast kupiony albo z prezentu) → Podcasty → „Twoje podcasty” → **Dokup lekcję** (albo „Moje konto” → przy podcaście „Dokup lekcję do tego podcastu”) → termin w oknie 12 tygodni → zgoda → płatność 80 zł. Po płatności: saldo +1 lekcja, termin umówiony, **dostęp do podcastu bez zmian** (prezent zostaje prezentem). Admin → Kalendarz: przy rezerwacji „podcast: P-00x · tytuł”. Odwołanie przez lektora + wybór zwrotu = zwrot 80 zł, podcast zostaje. Przy demo przycisku nie ma, a adres `/zakup/lesson_addon?podcast=<demo>` pokazuje komunikat.✅
8. **Podcast przy każdej lekcji (Admin):** Kalendarz (lista „Najbliższe”; lista „Odwołane, czekają na wybór kursanta” jest widoczna tylko do czasu, aż kursant wybierze nowy termin albo zwrot)✅, Panel (umówione lekcje)✅, karta kursanta („Umawianie lekcji”)✅, e-maile do kontakt@ (rezerwacja, zmiana, anulowanie, przepadek)✅  i wydarzenie w Kalendarzu Google ✅ pokazują podcast lekcji.✅ Pakiet 4/8: na podsumowaniu zakupu każdy termin dostaje jeden z wybranych podcastów (każdy podcast dokładnie raz)✅. Ręczne umówienie lekcji przez admina wymaga wyboru podcastu kursanta. Stare rezerwacje sprzed zmiany mają „—”.

---

## 6a. Etap 11: odwołania, zwroty, zgłoszenia, przedłużenie (Julia, Magda, Admin)

1. **Zgłoszenie „lekcja się nie odbyła”:** w e-mailu „Lekcja … rozliczona” albo w „Moje konto” → zakładka **Historia** → przy rozliczonej lekcji link **Zgłoś problem z tą lekcją** → opis → wyślij. Admin dostaje e-mail na kontakt@, sprawa jest w **Zgłoszenia** (termin odpowiedzi 14 dni). Po 72 h od rozliczenia przycisku nie ma, a link z e-maila pokazuje komunikat. Uznanie zgłoszenia = lekcja wraca do „Saldo lekcji”. ✅
2. **Przywróć lekcję (Admin):** karta kursanta → „Umawianie lekcji” → zakładka **Historia** → przy odbytej albo przepadłej lekcji link **Przywróć lekcję** → saldo +1, wpis „Przywrócona” w „Historii salda” (z numerem rezerwacji, terminem, podcastem i powodem), e-mail do kursanta. ✅
3. **Lektor odwołuje przed lekcją:** Admin → Kalendarz → **Odwołaj** → kursant dostaje e-mail; w „Moje konto” lekcja „odwołana przez lektora” z wyborem: **Wybierz nowy termin** (okno zakupu wydłuża się o czas od odwołania) albo **Zwrot za lekcję** → potwierdzenie → zwrot w Stripe = wartość jednej lekcji (pakiet 4: 490 × 80 ÷ 516 = 75,97 zł; „Lekcja do podcastu”: 80 zł), podcasty zostają, e-mail „Zwrot za odwołaną lekcję”. Część zapłacona kodem wraca jako nowy kod `ZWROT-…` (3 mies.). Lekcja z prezentu: tylko nowy termin. Oferta indywidualna: zgłoszenie do admina. Lekcja umówiona z puli też może mieć zwrot: zakup ustala system (kolejność transz); lekcja z prezentu ma tylko nowy termin. ✅ (80 zł i 75,97 zł)
4. **Lektora nie było na lekcji (kursant zgłasza) / lektor nieobecny / konflikt z kalendarzem:** Kursant → „Moje konto” → „Nadchodzące” → od początku lekcji do rozliczenia (15 min po końcu) link **Lektora nie ma na lekcji** → okno → **Potwierdzam** → lekcja trafia pod nagłówek „Lekcje, na które lektora nie było” z wyborem **Wybierz nowy termin** albo (lekcja z zakupu) **Wolę zwrot za tę lekcję**; e-mail „Lektora nie było na lekcji …” do kursanta i „Kursant zgłasza: lektora nie ma na lekcji” na kontakt@. Admin może to samo: Kalendarz → przy rozpoczętej lekcji **Lektor nieobecny** = jak p. 3. ✅ Konflikt: wydarzenie w Google w czasie zapłaconego terminu → odwołanie automatyczne + e-mail na kontakt@. (Zwrot po nieobecności lektora, ✅ na lekcji z pakietu.)
5. **Przedłużenie okna:** „Moje konto” → „Saldo lekcji” → **Przedłuż o 2 tygodnie** (zakup z lekcjami bez terminu, okno trwa) → data końca okna +2 tyg., e-mail. Ponowne przedłużenie tego zakupu dopiero po 12 tygodniach (przycisk nieaktywny z datą). ✅
6. **Wniosek o zwrot (do 28 dni od płatności) i reklamacja:** „Moje konto” → „Zwroty i reklamacje” → wybór zakupu + uzasadnienie / opis → wysłane. Admin → **Zgłoszenia** → **Uznaj** albo **Odrzuć** (odrzucenie wymaga uzasadnienia); zwrot pieniędzy robi przyciskiem **Zwróć z mojej winy** w karcie kursanta (blok zwrotów przy zakupie). Kursant dostaje e-mail z decyzją. 3 dni przed terminem odpowiedzi kontakt@ dostaje przypomnienie (raz na zgłoszenie). ✅

## 7. Flow 5: oferta „Podcasty i lekcje specjalnie dla Ciebie” (Prospekt) ✅

### 7.1. Zapytanie
1. Prospekt (zalogowany albo nie) → **Specjalnie dla Ciebie**.
2. Wypełnij: imię, `prospekt@neoneon.online`, cel nauki, branża, poziom, liczba podcastów 2, liczba lekcji 1; zaznacz zgodę dotyczącą polityki prywatności; Turnstile → **Wyślij zapytanie**.
3. „Dziękuję! Zapytanie dotarło…”. E-maile: potwierdzenie na prospekt@, powiadomienie o nowym zapytaniu na kontakt@ (z linkiem do panelu).

### 7.2. Oferta
1. Admin → **Zapytania** → otwórz zapytanie (status „Nowe”).
2. „Nowa oferta”: cena np. 399 zł, lekcje 1, „Podcasty do przygotowania” 1, wiadomość do prospekta → **Utwórz i wyślij ofertę**. Sekcja „Dodaj gotowe podcasty z biblioteki (opcjonalnie…)” jest zwinięta i niczego nie wymaga; rozwiń ją tylko, jeśli chcesz dorzucić gotowy podcast (np. TEST 4). Oferta z podcastem na zamówienie pokazuje „Lekcje ważne N mies. od dostarczenia pierwszego podcastu”.
3. Prospekt dostaje e-mail z linkiem `/oferta/<token>`; status zapytania „Oferta wysłana”.

### 7.3. Płatność
1. Prospekt otwiera link. Jeśli nie jest zalogowany: komunikat, że zakupy są przypisane do konta → logowanie → powrót na ofertę.
2. „Twoja oferta” pokazuje pozycje i cenę → zgoda → płatność kartą.
3. Admin → Zapytania: „Opłacone”; Admin → Prospekt: zakup „Oferta indywidualna”, saldo +1 lekcja, dostęp do TEST 4.
   Jeśli oferta miała podcasty na zamówienie, w ramce „Twoje zamówienia specjalnie dla Ciebie” (Moje konto) jest tekst „Okno ważności lekcji zaczyna się, gdy dostaniesz pierwszy podcast…” (w karcie kursanta: „czeka na start okna”); data końca pojawia się po pierwszym „Przypisz do zakupu” (7.4.3) i drugie przypisanie jej nie przesuwa.
   Lekcję z oferty Prospekt umawia sam: „Moje konto” → **Umów lekcję** (termin w okresie ważności z oferty, umówiony od razu).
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
| Przepadek nieumówionych lekcji po oknie, kody 100 zł za polecenia, kasowanie IP z rejestracji (60 dni) | codziennie 03:30 UTC | Logi: `[cron] expired lessons`, `[cron] referral credits`, `[cron] signup ip purged` |
| Rezerwacje: wygasłe trzymania, rozliczenie lekcji 15 min po końcu, ponowienie nieudanych zwrotów, przypomnienia o zgłoszeniach | co 10 minut | Logi: `[cron] bookings { … }` |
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

| #   | Test                                                                                            | Rozdz.    | OK / uwagi |
| --- | ----------------------------------------------------------------------------------------------- | --------- | ---------- |
| 1   | Demo gra bez konta, spis treści przewija                                                        | 1         |            |
| 2   | Niezalogowany `/api/audio/podcast-test-paid` → 401                                              | 1         |            |
| 3   | Rejestracja: Turnstile, regulamin, polityka, poziom; zgoda marketingowa niezaznaczona           | 1         |            |
| 4   | E-mail potwierdzający, wersje dokumentów zapisane                                               | 1         |            |
| 5   | Admin: podcast, audio, 3 ćwiczenia; bez zakupu/prezentu brak dostępu                            | 2         |            |
| 6   | Kalendarz: sekret iCal, godziny pracy, wyjątek, ustawienia                                      | 3.0       |            |
| 7   | Wydarzenie w Google blokuje termin (z przerwą)                                                  | 3.0       |            |
| 8   | Podcast 49 zł; e-mail z treścią zgody; strona sukcesu niczego nie nadaje                        | 3.1       |            |
| 9   | Podcast + lekcja 129 zł z terminem; BLIK; trzymanie 30 min; po 15:30 najbliżej 17:00            | 3.2       |            |
| 10  | Termin od razu umówiony; konflikt z Google = odwołanie                                          | 3.2, 6a.4 |            |
| 11  | Pakiet 4/8: od 1 do N terminów w 12 tyg., checkbox, reszta w saldzie                            | 3.3       |            |
| 12  | Odwołanie przez lektora: nowy termin albo zwrot wartości lekcji                                 | 6a.3      |            |
| 13  | Porzucona płatność zwalnia terminy po 30 min                                                    | 3.4       |            |
| 14  | Dwie równoległe rezerwacje tego samego terminu: przechodzi jedna                                | 3.4       |            |
| 15  | Katalog: „Twoje podcasty” + „Dokup”; posiadanego nie da się kupić                               | 3.5       |            |
| 16  | Koszyk: ceny 2/3/4/8 szt. wg wzoru, kwota w Stripe = koszyk, wszystkie podcasty nadane          | 3.5       |            |
| 17  | Pakiet tylko przy poziomie i dość podcastach z poziomu                                          | 3.5a      |            |
| 18  | Customer Portal                                                                                 | 3.6       |            |
| 19  | Ponowne zdarzenie webhooka nie dubluje                                                          | 3.7       |            |
| 20  | Odstąpienie 14 dni: 303,88 zł (pakiet 4), 582,95 zł (pakiet 8), e-mail z wyliczeniem            | 3.8       |            |
| 21  | Zwrot z mojej winy: limit kwoty, zabierz/zostaw lekcje                                          | 3.8       |            |
| 22  | Pełny zwrot w Stripe cofa zakup; spór: e-mail i znacznik                                        | 3.8       |            |
| 23  | Player, odpowiedzi niewidoczne przed wysłaniem, wznowienie, URL wygasa, 2 urządzenia            | 4         |            |
| 24  | Polecenie: 300 zł w 30 dni → kod 100 zł po 30 dniach                                            | 5.2       |            |
| 25  | Kod: checkbox przy zakupie, zakup za 0 zł, jednorazowy, tylko ambasador                         | 5.3       |            |
| 26  | 299 zł / zwrot poniżej 300 / po 31 dniach → brak kodu; wstrzymanie w panelu                     | 5.4       |            |
| 27  | Zmiana terminu ≥ 12 h, bez limitu, od razu                                                      | 6         |            |
| 28  | Anulowanie ≥ 12 h wraca do salda; < 12 h i nieobecność przepadają; rozliczenie 15 min po lekcji | 6         |            |
| 29  | Lekcje z prezentu/oferty: rezerwacja w „Moje konto”                                             | 6         |            |
| 29a | Zgłoszenie w 72 h, przywróć lekcję, przedłużenie 2 tyg./12 tyg., wniosek o zwrot i reklamacja   | 6a        |            |
| 30  | Oferta indywidualna: zapytanie, oferta, płatność z kontem, raz                                  | 7         | ✅         |
| 31  | Konto po ofercie: zamówienie, „gotowe X z Y”, bez zachęt do ponownej płatności                  | 7.4       | ✅         |
| 32  | Zmiana tekstu w Sanity widoczna; Podgląd                                                        | 8         |            |
| 33  | Kopia bazy w R2                                                                                 | 9         |            |

---

## 11. Przed startem dla prawdziwych kursantów

- **Przed betą (etap UI):** regulamin i polityka prywatności w Sanity w wersji, którą znajomi zaakceptują (ostatecznej albo oznaczonej jako beta; lista zapisów: CLAUDE.md, rozdz. 10).
- **Beta u znajomych:** działa na `jagadam.pavulon-cool.workers.dev` (plan Workers Paid), Stripe w trybie Sandbox (płatności nieprawdziwe; znajomi dostają karty testowe z rozdz. 0). Domenę `jagadam.online` podpinamy dopiero po becie.
- **Po becie, przed startem:** usunąć dane z beta testów razem z danymi z developmentu (konta testowe i konta znajomych, ich zakupy, rezerwacje i zgłoszenia, podcasty „TEST — …” w Sanity i ich ćwiczenia w D1); podpiąć domenę `jagadam.online`; przełączyć Stripe na prawdziwe płatności (klucze i ceny live, nowy webhook) i sprawdzić je jedną własną płatnością z późniejszym zwrotem.
- **Kod za polecenie** pokrywa najwyżej kwotę zamówienia; niewykorzystana reszta przepada (kod jednorazowy).
- **Poza prototypem:** wielu lektorów, język ukraiński, faktury i KSeF, newsletter, praca nad wyglądem (CLAUDE.md, rozdz. 9).
