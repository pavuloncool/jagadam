# Audyt redundancji UI — propozycja (4.12.2026)

Zgodnie z CLAUDE.md rozdz. 8 („URGENT: audyt redundancji UI”). Nic z tego nie jest jeszcze zmienione. Każdy punkt to osobna decyzja: wpisz przy numerze **TAK**, **NIE** albo uwagę. Teksty w cudzysłowach to aktualne wartości z Sanity.

Zasada: niczego nie dodajemy. Usuwamy, łączymy albo chowamy pod „pokaż szczegóły” (rozwijany blok, taki jak dziś „Reklamacja” na koncie).

Źródło: kod stron i opublikowane teksty `copy*-pl`. Ekranów nie oglądałem na żywo; przed wdrożeniem każdy punkt sprawdzę na koncie testowym.

---

## Najważniejsze w skrócie

1. **Liczba „lekcje do umówienia” jest na „Moje konto” w 3–4 miejscach**, za każdym razem w innej formie.
2. **Zasady lekcji (12 h, przepadek, spóźnienie, 72 h, okno) powtarzamy na każdym ekranie**, czasem 3 razy na jednej stronie.
3. **Karta kursanta w panelu pokazuje saldo dwa razy i ma dwie historie** (lekcji i salda), które w dużej części mówią to samo.
4. **Te same lekcje i te same przyciski są w trzech miejscach panelu**: pulpit `/admin`, Kalendarz i karta kursanta.
5. **„Twoje podcasty” są i na koncie, i w katalogu**, z tymi samymi przyciskami.
6. **W Sanity jest około 45 martwych tekstów** po starej „akceptacji w 24 h” (Etap 8). Redaktor widzi w Studio pola, których strona już nie używa, na przykład „Termin zarezerwowany. Lektor potwierdzi go w ciągu 24 godzin.”

---

## 1. „Moje konto” (`/konto`)

Kolejność dziś: tytuł → „Cześć, …!” → link „Poleć” → **Twój poziom** → oferta czekająca na płatność → **Twoje zamówienia specjalnie dla Ciebie** → **Lekcje** → **Zwroty i reklamacje** → **Twoje podcasty** → „Dokup…” → „Płatności (Stripe)”.

### 1.1 Liczba lekcji powtarza się w kilku formach

Kursant z pakietem i prezentem widzi dziś jednocześnie:
- „Lekcje: 6 · do umówienia: 2 · umówione: 1 · odbyte: 3. Każda lekcja trwa 50 minut.”
- zakładkę „Nadchodzące (1)”, czyli tę samą liczbę umówionych drugi raz,
- listę źródeł: „Prezent: 1 do umówienia, do 18.12”,
- sekcję „Okno ważności lekcji”: „Pakiet 4 z 1.12: do umówienia 1, okno do 23.02.” i pod nią przycisk „Przedłuż o 2 tygodnie”,
- przy zamówieniu specjalnym: „Lekcje w zamówieniu: 4. Są już w Twoim saldzie lekcji.”

**Propozycja:**
- **1.1a** Zostaje jedna linia podsumowania: „Lekcje: 6 · do umówienia: 2 · umówione: 1 · odbyte: 3”. Znika „Każda lekcja trwa 50 minut.” (50 minut jest w opisie produktu, na stronie zakupu i w e-mailu).
- **1.1b** Lista źródeł („Prezent: …”) i sekcja „Okno ważności lekcji” łączą się w **jedną listę „Do umówienia”**. Jeden wiersz na źródło, np. „Pakiet 4 z 1.12: 1, do 23.02 [Przedłuż o 2 tygodnie]” albo „Prezent: 1, do 18.12”. Pod listą jeden przycisk „Umów lekcję”. Znika nagłówek „Okno ważności lekcji” i dopisek „Okno przedłużasz dla całego zakupu, najwyżej raz na 12 tygodni.” (kiedy przedłużyć nie można, wiersz już dziś pokazuje „Kolejne przedłużenie możliwe od …”).
- **1.1c** W zamówieniu specjalnym znika „Lekcje w zamówieniu: 4. Są już w Twoim saldzie lekcji.”, bo te lekcje są w liście z 1.1b jako „Zamówienie specjalne: 4, …”. Dopisek „Okno ważności lekcji zaczyna się, gdy dostaniesz pierwszy podcast przygotowany dla Ciebie.” przenosimy do tego wiersza zamiast daty.

### 1.2 Zasady lekcji trzy razy na jednej stronie

W sekcji „Lekcje” są dziś trzy teksty z zasadami:
- pod nadchodzącymi lekcjami: „Lekcja kończy się o planowanej godzinie. Jeśli się spóźnisz, lektor czeka 10 minut; potem lekcja przepada.”,
- na dole sekcji: „Termin możesz zmienić albo anulować najpóźniej 12 godzin przed lekcją. Anulowana lekcja wraca do salda; później albo przy nieobecności lekcja przepada. Po lekcji masz 72 godziny, żeby zgłosić, że się nie odbyła.”,
- przycisk „Anuluj (lekcja przepadnie)” i okno potwierdzenia, które w chwili kliknięcia i tak mówi, co się stanie.

Kursant zaakceptował te zasady przy zakupie („Zasady lekcji” na stronie zakupu), ma je w regulaminie i w e-mailu z potwierdzeniem.

- **1.2** Oba stałe dopiski znikają z konta. Skutki działania zostają tam, gdzie są potrzebne: w etykiecie „Anuluj (lekcja przepadnie)” i w oknach potwierdzenia. *Wariant łagodniejszy:* oba teksty schowane pod jednym rozwijanym „Zasady lekcji”.

### 1.3 Lekcje odwołane przez lektora: liczba i lista naraz

Dziś w linii podsumowania jest „Odwołane przez lektora, czekają na Twój wybór: 1.”, a tuż pod nią ta sama lekcja z nagłówkiem „Lekcje odwołane przez lektora”. Przy nieobecności lektora jest druga, osobna lista („Lekcje, na które lektora nie było”) z tymi samymi przyciskami.

- **1.3a** Liczba w linii podsumowania znika, bo lista jest tuż pod nią.
- **1.3b** Obie listy łączą się w jedną: „Czekają na Twój wybór”. W wierszu zostaje powód („Lektor odwołał lekcję 5.12, 10:00” / „Lektora nie było na lekcji 5.12, 10:00”) i przyciski „Wybierz nowy termin” / „Wolę zwrot za tę lekcję”.
- **1.3c** Długi dopisek pod wierszem („Lekcja nie przepada. Wybierz nowy termin albo zwrot pieniędzy za tę lekcję. Do Twojej decyzji okno ważności stoi w miejscu.”) skracamy do „Do Twojej decyzji okno ważności stoi w miejscu.”, bo resztę mówią przyciski.

### 1.4 Historia lekcji

- **1.4a** Pod zakładką „Historia (5)” jest jeszcze nagłówek „Historia lekcji”. Nagłówek znika.
- **1.4b** Każda lekcja w historii ma pod spodem pełny dziennik zdarzeń z godziną i autorem, np. „Lekcja umówiona · 1.12, 14:03”, „Lekcja rozliczona jako odbyta · 3.12, 11:10 · system”. Kursantowi wystarczy jedna linia: „3.12, 10:00 · P-006 TEST 4 · odbyta” i link „Zgłoś problem z tą lekcją (do …)”. **Propozycja:** u kursanta dziennik zdarzeń schowany pod rozwijanym „szczegóły” przy lekcji albo całkiem usunięty. W karcie kursanta w panelu zostaje jak jest, bo tam jest potrzebny przy reklamacjach.

### 1.5 Zamówienie specjalne: podcasty dwa razy

Gotowe podcasty na zamówienie są wypisane w sekcji „Twoje zamówienia specjalnie dla Ciebie” (z linkiem „Umów lekcję”) i drugi raz niżej, w „Twoje podcasty” (z odznaką „na zamówienie” i tym samym „Umów lekcję”).

- **1.5** Sekcja zamówienia zostaje z jedną informacją: „Podcasty przygotowywane dla Ciebie: gotowe 1 z 3” i „Pozostałe pojawią się tutaj, gdy będą gotowe. Dostaniesz e-mail.” Lista gotowych tytułów znika, bo są w „Twoje podcasty”. Jeśli przyjmiesz 1.1c, w sekcji zostają tylko te dwie linie i data opłacenia.

### 1.6 Poziom

Dziś zawsze widać poziom, listę wyboru z przyciskiem „Zapisz poziom” i długi dopisek: „Poziom deklarujesz na własną odpowiedzialność. Reklamacje z powodu niedopasowania poziomu uwzględniamy tylko przy poziomie potwierdzonym przez lektora. Zmiana poziomu kasuje potwierdzenie.”

- **1.6** Widać tylko „Poziom: B1 · zadeklarowany przez Ciebie”. Lista wyboru i dopisek chowają się pod rozwijanym „Zmień poziom”, bo dopisek dotyczy właśnie zmiany. Formularz „Ustalmy Twój poziom” (konto bez poziomu) zostaje bez zmian.

### 1.7 Karty podcastów na koncie

Karta ma tytuł, poziom, odznakę, **pełny opis**, „Nr podcastu: P-007” i linki.

- **1.7a** Opis znika z kart na koncie. Kursant zna kupiony podcast, a opis jest na stronie podcastu i w katalogu. Numer przenosimy do linii tytułu („TEST 4 · A2 · P-006”).
- **1.7b** (do rozważenia, nie rekomenduję zmiany) Pakiet z 4 podcastami ma „Odstąp od umowy” na każdej z 4 kart. Tak ustaliliśmy 2.12 (link zaznacza lekcję klikniętego podcastu), więc zostawiam. Piszę o tym, bo przy pakiecie 8 to 8 identycznie wyglądających linków.

### 1.8 Martwy fragment

- **1.8** Komunikat „Prośba o termin wysłana {date}. Odpowiem mailowo.” dotyczy próśb o termin sprzed kalendarza (status `new`). Od Etapu 11 nic takich próśb nie tworzy. Usuwamy go z konta (i z panelu, zob. 4.4 i 5.1).

---

## 2. Katalog (`/podcasty`)

### 2.1 „Twoje podcasty” drugi raz

Zalogowany kursant widzi w katalogu sekcję „Twoje podcasty” z przyciskami „Słuchaj”, „Umów lekcję”/„Dokup lekcję” i „Odstąp od umowy”, czyli to samo, co na „Moje konto”. Pod nią jest „Dokup” z dopiskiem „Masz już swoje materiały powyżej. Tu możesz dokupić kolejne.”

Sekcja powstała w Etapie 6, żeby katalog nie proponował ponownego zakupu posiadanych podcastów. Dziś załatwia to już sam filtr: w „Dokup” są tylko podcasty, których kursant nie ma.

- **2.1** Sekcja „Twoje podcasty” i dopisek „Masz już swoje materiały powyżej…” znikają z katalogu. Katalog = tylko to, co można kupić. Zostaje komunikat „Masz już wszystkie podcasty z biblioteki.”, kiedy nie ma nic do kupienia.

### 2.2 Trzy przyciski przy każdym podcaście

Przy każdym podcaście są „Kup podcast – 49 zł”, „Do koszyka” i „Podcast z lekcją – 129 zł”. „Kup podcast” i „Do koszyka” z jednym podcastem kończą się tym samym (49 zł).

- **2.2** (decyzja biznesowa, nie mam rekomendacji) Usunąć „Kup podcast” i zostawić „Do koszyka” + „Podcast z lekcją”? Plus: o jeden przycisk mniej przy każdym podcaście i jedna droga zakupu podcastów. Minus: zakup jednego podcastu to jeden krok więcej (koszyk).

---

## 3. Zakup (`/zakup/[product]`), krok podsumowania

Przy pakiecie, w którym kursant wybrał np. 1 z 4 terminów, na jednej stronie jest:
- na górze: „Lekcje z tego zakupu odbywają się w ciągu 12 tygodni od zakupu (do 26.02).”
- „Pozostałe lekcje (3) trafią do Twojego salda lekcji. Terminy wybierzesz później w „Moje konto”.”
- ramka „Zasady lekcji” (12 h, spóźnienie, **12 tygodni**, przedłużenie, 14 dni, odwołanie przez lektora),
- checkbox: „Wiem, że pierwszą lekcję rezerwuję teraz, a kolejne lekcje z tego zakupu zarezerwuję sam(a) w „Moje konto” … w ciągu 12 tygodni od zakupu. Lekcje nieumówione w tym czasie przepadają (okno można przedłużyć).”
- checkbox zgody prawnej,
- „Wybrane terminy trzymamy dla Ciebie przez 30 minut, na czas płatności.”

12 tygodni są tu trzy razy, „pozostałe umówisz później” dwa razy (a w kroku 2 trzeci raz: „Pierwszą lekcję rezerwujesz teraz, pozostałe możesz umówić później.”).

- **3.1** Znika „Pozostałe lekcje (3) trafią do Twojego salda…”: checkbox mówi to samo, a kursant musi go zaznaczyć.
- **3.2** Z ramki „Zasady lekcji” wypada zdanie o oknie 12 tygodni i przedłużeniu, bo jest na górze strony i w checkboxie. Zostaje: 12 h, spóźnienie, 14 dni, odwołanie przez lektora.
- **3.3** W kroku 2 podpowiedź skraca się do „Zaznacz od 1 do 4 terminów. Godziny są podane w czasie polskim.” Znika „Każda lekcja to jedno spotkanie z lektorem, 50 minut.”, bo na podsumowaniu przy każdym terminie jest „(50 min)”, a długość lekcji jest w opisie produktu.
- Treści zgód (`purchase.consent.*`) **nie ruszam**, bo są do prawnika (CLAUDE.md rozdz. 10).

---

## 4. Karta kursanta w panelu (`/admin/uzytkownicy/[id]`)

Kolejność dziś: nagłówek → **Poziom** → **Umawianie lekcji** (saldo, zakładki Nadchodzące/Historia, formularz „Umów lekcję bez prośby kursanta”) → **Zgłoszenia i reklamacje** → **Zakupy** (tabela, zwroty) → **Saldo lekcji** (saldo, prezent, „Odnotuj odbytą…”, „Ważność lekcji”, „Historia salda”) → **Dostęp do podcastów**.

### 4.1 Saldo dwa razy, w trzech formach

- „Umawianie lekcji”: „Pozostało 3 z 6 (wykorzystane: 3). · umówione: 1, prośby czekające: 0”
- „Saldo lekcji”: znowu „Pozostało 3 z 6 (wykorzystane: 3).”
- „Ważność lekcji”: „Zakup: 4 lekcji, wolnych 1, ważne do 23.02 (#22)”, czyli trzeci raz te same liczby w podziale na transze.

Do tego linia salda nie jest w tej samej formie co u kursanta („Lekcje: 6 · do umówienia: 2 · umówione: 1 · odbyte: 3”). Właściciel i kursant patrzą na te same liczby opisane inaczej.

- **4.1a** Sekcje „Umawianie lekcji” i „Saldo lekcji” łączą się w jedną: **„Lekcje”**. Na górze jedna linia w tej samej formie co u kursanta: „Lekcje: 6 · do umówienia: 2 · umówione: 1 · odbyte: 3”. Znika „prośby czekające: 0” (zob. 1.8).
- **4.1b** „Ważność lekcji” i „Historia salda” chowają się pod jednym rozwijanym „Szczegóły salda (transze i historia zmian)”. Są potrzebne przy sprawdzaniu reklamacji, nie przy codziennej pracy.
- **4.1c** Dopisek „Lekcje odbyte, umówione i czekające na termin zużywają transze od najwcześniej wygasającej…” znika albo idzie do środka tego rozwijanego bloku.

### 4.2 Dwie historie

„Historia lekcji” (zakładka) i „Historia salda” (tabela) mają dziś po wpisie na każdą odbytą, przepadłą i przywróconą lekcję. Wiersz salda pokazuje już numer rezerwacji, termin i podcast, więc te wiersze to dosłownie te same zdarzenia drugi raz. Historia salda wnosi coś nowego tylko przy zakupach, prezentach, korektach, zwrotach i przedłużeniach.

- **4.2** Zostaje jak w 4.1b: „Historia lekcji” widoczna, „Historia salda” zwinięta. (Tabeli nie skracam do samych wpisów bez rezerwacji, bo przy reklamacji potrzebny jest pełny zapis.)

### 4.3 Każda umówiona lekcja ma pełny formularz zmiany terminu

Pod każdą umówioną lekcją stoi pole daty z przyciskiem „Zmień termin” i trzy akcje: „Odbyta (rozlicz teraz)”, „Nieobecność kursanta”, „Odwołaj (kursant wybierze nowy termin albo zwrot)”. Przy 6 umówionych lekcjach (Ola) to 6 formularzy.

- **4.3a** Pole daty chowa się za linkiem „Zmień termin” (jak u kursanta).
- **4.3b** „Odbyta (rozlicz teraz)”: od Etapu 11 lekcje rozlicza cron 15 minut po końcu. Czy przycisk jest Ci jeszcze potrzebny? Jeśli nie, usuwamy.
- **4.3c** „Odnotuj odbytą lekcję bez terminu” (sekcja Saldo): zużywa lekcję bez rezerwacji i bez podcastu, a od Etapu 10 każda lekcja ma podcast. Czy go usuwamy? Jeśli trzeba odnotować lekcję wstecz, robi się to formularzem „Umów lekcję” z przeszłą datą.
- **4.3d** Etykieta „Odwołaj (kursant wybierze nowy termin albo zwrot)” skraca się do „Odwołaj”, jak w Kalendarzu. Skutki mówi okno potwierdzenia.

### 4.4 Martwe fragmenty

- **4.4** „Prośby czekające na termin” (karta z „Prośba z …” i „Anuluj prośbę”): zob. 1.8. Usuwamy.

---

## 5. Pulpit `/admin`, Kalendarz, Zgłoszenia: to samo w trzech miejscach

| Informacja | Pulpit `/admin` | Kalendarz | Karta kursanta | Pasek nowych spraw (góra panelu) |
|---|---|---|---|---|
| Najbliższe umówione lekcje | „Umówione lekcje” | „Najbliższe lekcje” (z akcjami) | „Nadchodzące” (z akcjami) | — |
| Odwołane, czekają na kursanta | „Odwołane lekcje czekają na wybór kursanta: n” | lista „Odwołane, czekają…” | karta „Odwołana przez lektora” | — |
| Otwarte zgłoszenia | „Otwarte zgłoszenia i reklamacje: n” | — | sekcja „Zgłoszenia i reklamacje” | „Otwarte zgłoszenia: n” |
| Nowe zapytania o ofertę / poziom | dwie linie z liczbami | — | — | „nowe zapytania” |
| Akcje „Nieobecność kursanta”, „Odwołaj” | — | tak | tak | — |

- **5.1** Pulpit `/admin`: znika „Umówione lekcje” (to jest Kalendarz) i martwe „Prośby czekające na termin”. Zostaje to, czego nie ma nigdzie indziej: „Lekcje do umówienia” (kto ma wolne lekcje), „Podcasty wg poziomu”, linki z liczbami. Linie z liczbami zgłoszeń i zapytań zostają, bo prowadzą do list. Dopisek „Teksty strony, opisy podcastów… edytujesz w Studio…” znika, bo wiesz to.
- **5.2** Akcje na lekcjach („Nieobecność kursanta”, „Odwołaj”, „Lektor nieobecny”) są tylko w Kalendarzu. Karta kursanta pokazuje nadchodzące lekcje jako zwykłą listę z linkiem do Kalendarza. W karcie zostają: ręczne umówienie lekcji, „Przywróć lekcję” w historii i zwroty. *(Alternatywa: zostawić akcje w obu miejscach. Wtedy przyjmij tylko 4.3.)*
- **5.3** Kalendarz: długi dopisek „Na spóźnionego kursanta czekasz 10 minut. Potem „Nieobecność kursanta” (lekcja przepada). Lekcja kończy się o planowanej godzinie. Umówione lekcje rozliczają się same 15 minut po końcu.” znika. Skutek mówi okno potwierdzenia „Nieobecność kursanta” („…czekałeś 10 minut? Lekcja przepadnie…”). Informacja o Google („Zajętość z Google: plik pobrany …”) jest już zwinięta, zostaje.
- **5.4** Zgłoszenia: dopisek na górze („Na każde zgłoszenie odpowiadasz w 14 dni… Zwrot pieniędzy robisz przyciskiem „Zwrot z mojej winy”…”) powtarza się w podpowiedzi przy każdym zgłoszeniu („Zwrot z dobrej woli: najpierw „Zwrot z mojej winy” w karcie kursanta…”). Górny dopisek znika, podpowiedzi przy zgłoszeniach zostają, bo są dopasowane do rodzaju.

---

## 6. Martwe teksty w Sanity (porządek w Studio, bez zmian na stronach)

Pola w `sanity/copyFields.ts` i w Studio, których żaden kod już nie używa. Prawie wszystkie zostały po akceptacji w 24 h i prośbach o termin:

- **Moje konto:** `account.booking.sent` („Termin zarezerwowany. Lektor potwierdzi go w ciągu 24 godzin.”), `account.booking.awaiting`, `account.booking.rescheduleAwaiting`, `account.booking.rescheduleSent`, `account.booking.forfeited`, `account.lessons` („Zostało {left} z {total} lekcji…”), `account.lessons.balance`, `account.lessons.free`, `account.lessons.validUntil`, `account.lessons.scheduledTitle`, `account.report.title`, `account.report.link`.
- **Kalendarz w panelu (21):** `admin.calendar.pendingTitle`, `pendingEmpty`, `timeLeft`, `accept`, `reject`, `accepted`, `rejected`, `rejectedRefund`, `rejectRefundHint` (usterka „podcasty też wracają” z HANDOFF znika razem z nim), `rejectPoolHint`, `confirmRejectRefund`, `confirmRejectPool`, `timeoutTitle`, `timeoutRefund`, `timeoutPool`, `rescheduleTitle`, `rescheduleLine`, `rescheduleKeep`, `rescheduleAccepted`, `rescheduleRejected`, `errConfirm`.
- **Panel, inne:** `admin.home.pendingBookings`, `admin.pulse.bookings`, `admin.requests.title`, `admin.requests.empty`, `admin.schedule.awaiting`, `admin.schedule.pastTitle`, `admin.schedule.past.done`, `admin.schedule.past.forfeited`.
- **Pozostałe:** `catalog.owned`, `ex.yourAnswer`, `ex.loginToSave`, `offer.errVerify`.

- **6.1** Usuwamy te pola z `copyFields.ts` i wartości z dokumentów `copy*-pl` (po `npm run studio:deploy`). Liczbę atrybutów Sanity podam po zmianie.

Jeśli przyjmiesz punkty z części 1–5, ich teksty (np. `account.lessonsHint`, `account.lessons.lateNote`, `catalog.buyMoreIntro`, `purchase.restInBalance`, `admin.home.studioHint`) dołączą do tej listy.

---

## Jak dalej

1. Wpisujesz decyzje przy numerach (albo mówisz: „wszystko TAK oprócz …”).
2. Wdrażam ekran po ekranie, w kolejności: Moje konto → zakup → katalog → karta kursanta → pulpit/Kalendarz/Zgłoszenia → Sanity. Każdy ekran sprawdzam na koncie testowym przed następnym.
3. Na koniec krótki raport: co zniknęło, co się połączyło, liczba atrybutów Sanity.
