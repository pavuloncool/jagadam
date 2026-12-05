# Plan wdrożenia audytu UI (5.12.2026)

Źródło: decyzje z nakładki (`docs/audit-decisions.json`, 33 z 33) do `docs/AUDYT-UI.md`. Wynik: 31 × TAK, 2 × NIE (1.1c, 4.3b), uwagi przy 1.1c, 1.7b i 2.2.

Nic jeszcze nie jest zmienione. Po akceptacji wdrażam ekran po ekranie i sprawdzam każdy ekran na koncie testowym, zanim przejdę do następnego.

---

## Jak czytam Twoje uwagi

- **1.1c NIE:** linia „Lekcje w zamówieniu: 4. Są już w Twoim saldzie lekcji.” zostaje w sekcji zamówienia specjalnego. Rozróżnienie lekcji z zamówienia specjalnego i lekcji kupionych prywatnie zostaje w dwóch miejscach:
  - w tej linii;
  - w nowej liście „Do umówienia” (1.1b), gdzie każde źródło ma osobny wiersz („Zamówienie specjalne: 4, …”, „Pakiet 4 z 1.12: 1, …”).

  Lekcje z zamówienia nigdzie nie zleją się z prywatnymi. W zapisie (transze `lesson_grants`) nic się nie zmienia.
- **1.5 przy 1.1c NIE:** sekcja zamówienia zachowuje:
  - liczbę lekcji;
  - „gotowe X z Y” i informację o e-mailu;
  - datę opłacenia.

  Znika tylko lista tytułów gotowych podcastów. Te podcasty są niżej, w „Twoje podcasty”, z odznaką „na zamówienie”.
- **1.7b (uwaga):** „Odstąp od umowy” zostaje przy każdej parze lekcja + podcast z pakietu. To dzisiejsze działanie, więc bez zmian.
- **2.2 (TAK z zastrzeżeniem):**
  - Z katalogu znika „Kup podcast – 49 zł”. Zostają „Do koszyka” i „Podcast z lekcją – 129 zł”, a jeden podcast kupuje się przez koszyk za 49 zł.
  - Koszyk ma już oba elementy z Twojej uwagi: link „Dodaj kolejne podcasty” i zdanie „Każdy kolejny podcast w koszyku obniża cenę, coraz mniej, najwyżej o 20%.”. Dziś link stoi na samym dole, pod przyciskiem płatności. Przenoszę go do ramki z ceną, tuż pod to zdanie, żeby był widoczny przed płatnością. Bez nowych tekstów.
  - Adres `/zakup/podcast` zostaje, bo nie psuje starych linków. Znika tylko przycisk.
- **4.3b NIE:** „Odbyta (rozlicz teraz)” zostaje.
- **5.2 TAK razem z 4.3:** akcje na umówionych lekcjach są tylko w Kalendarzu. Kalendarz ma dziś „Nieobecność kursanta”, „Lektor nieobecny” i „Odwołaj”. Brakuje w nim „Zmień termin” i „Odbyta (rozlicz teraz)”, które są tylko w karcie kursanta. Dlatego te dwie akcje **przenoszę** do Kalendarza:
  - „Zmień termin” schowane za linkiem (4.3a);
  - „Odbyta” bez zmian (4.3b NIE).

  W karcie kursanta zostaje lista nadchodzących lekcji z linkiem do Kalendarza, ręczne umówienie lekcji, „Przywróć lekcję” w historii i zwroty.
- **4.3d** w praktyce wynika z 5.2: „Odwołaj (kursant wybierze…)” znika z karty razem z akcjami. W Kalendarzu już jest krótkie „Odwołaj”. Obie akcje robią to samo (`cancelByTutor`, powód „tutor”).

## Wybory, które robię sam (powiedz, jeśli inaczej)

- **1.2:** wariant „zwiń”. Oba teksty z zasadami trafiają pod jeden rozwijany „Zasady lekcji”.
- **1.4b:** dziennik zdarzeń lekcji u kursanta chowam pod rozwijanym „Szczegóły” przy każdej lekcji. Nie usuwam go, bo przy reklamacji kursant może go potrzebować. W karcie kursanta w panelu zostaje rozwinięty.
- **4.1c:** dopisek o transzach przenoszę do środka „Szczegółów salda”. Nie usuwam go, bo tłumaczy tabelę, która jest w tym bloku.

---

## Zmiany ekran po ekranie

### 1. „Moje konto” (`/konto`)
- **1.1a** Linia salda bez „Każda lekcja trwa 50 minut.”
- **1.1b** Lista źródeł i „Okno ważności lekcji” stają się jedną listą „Do umówienia”: jeden wiersz na źródło, przy wierszu „Przedłuż o 2 tygodnie”, pod listą jeden „Umów lekcję”. Znikają nagłówek „Okno ważności lekcji” i dopisek o przedłużaniu.
- **1.2** Dopisek o spóźnieniu i dopisek o 12 h / 72 h trafiają pod rozwijany „Zasady lekcji”.
- **1.3a–c** W linii salda znika liczba odwołanych lekcji. Dwie listy (odwołane przez lektora i lektor nieobecny) łączą się w jedną „Czekają na Twój wybór” z powodem w wierszu. Dopisek pod wierszem skracam do „Do Twojej decyzji okno ważności stoi w miejscu.”
- **1.4a–b** Znika nagłówek „Historia lekcji”, a dziennik zdarzeń chowa się pod „Szczegóły”.
- **1.5** Z sekcji zamówienia specjalnego znika lista tytułów gotowych podcastów.
- **1.6** Widać tylko „Poziom: … · zadeklarowany przez Ciebie”. Lista wyboru i dopisek chowają się pod „Zmień poziom”.
- **1.7a** Z kart podcastów znika opis, a numer przechodzi do linii tytułu.
- **1.8** Znika komunikat o prośbie o termin. W bazie produkcyjnej nie ma ani jednej takiej prośby.

### 2. Zakup (`/zakup/[product]`)
- **3.1** Znika „Pozostałe lekcje (n) trafią do Twojego salda…”.
- **3.2** Z „Zasad lekcji” znika zdanie o oknie 12 tygodni i przedłużeniu.
- **3.3** Z podpowiedzi przy terminach znikają „Pierwszą lekcję rezerwujesz teraz…” i „Każda lekcja to jedno spotkanie z lektorem, 50 minut.”
- Treści zgód (`purchase.consent.*`) bez zmian, bo czekają na prawnika.

### 3. Katalog i koszyk
- **2.1** Z katalogu znika sekcja „Twoje podcasty” i dopisek „Masz już swoje materiały powyżej…”. Gdy nie ma nic do kupienia, zostaje komunikat, że kursant ma już wszystkie podcasty.
- **2.2** Znika „Kup podcast”, a link „Dodaj kolejne podcasty” w koszyku przechodzi do ramki z ceną.

### 4. Karta kursanta (`/admin/uzytkownicy/[id]`)
- **4.1a** „Umawianie lekcji” i „Saldo lekcji” łączą się w jedną sekcję „Lekcje”. Na górze jest linia salda w tej samej formie co u kursanta, bez „prośby czekające”.
- **4.1b / 4.2 / 4.1c** „Ważność lekcji”, „Historia salda” i dopisek o transzach trafiają pod jeden rozwijany „Szczegóły salda (transze i historia zmian)”. „Historia lekcji” zostaje widoczna.
- **4.3c** Znika „Odnotuj odbytą lekcję bez terminu” razem z akcją serwera.
- **4.4** Znika martwa karta „Prośby czekające na termin”.
- **5.2** Nadchodzące lekcje to zwykła lista z linkiem „Kalendarz”, bez formularzy i przycisków.

### 5. Panel: pulpit, Kalendarz, Zgłoszenia
- **5.1** Z pulpitu `/admin` znikają „Umówione lekcje”, martwe „Prośby czekające na termin” i dopisek o Studio.
- **5.2 / 4.3a** Do „Najbliższych lekcji” w Kalendarzu przechodzą „Zmień termin” (link, po kliknięciu pole daty) i „Odbyta (rozlicz teraz)”.
- **5.3** Z Kalendarza znika długi dopisek o spóźnieniu i rozliczaniu.
- **5.4** Ze Zgłoszeń znika górny dopisek. Podpowiedzi przy zgłoszeniach zostają.

### 6. Sanity
- **6.1** Usuwam 45 martwych pól z `copyFields.ts` i ich wartości z dokumentów `copy*-pl` w Studio. Dołączają do nich teksty, które przestaną być używane po zmianach z części 1–5 (np. `account.lessonsHint`, `catalog.buyMoreIntro`, `catalog.buy`, `purchase.restInBalance`, `admin.home.studioHint`, `admin.lessons.useSubmit`, `admin.calendar.lateHint`).
- Kolejność:
  1. Zmiana kodu i `copyFields.ts`.
  2. `npm run studio:deploy`.
  3. Usunięcie wartości z dokumentów.
  4. `node scripts/copy-check.ts`.
  5. `npm run sanity:stats`: dziś 963 / 2000, podam wynik po zmianie.
- Usunięcia wartości w Sanity nie da się cofnąć jednym kliknięciem. Wcześniej zapiszę kopię usuwanych wartości do `docs/` (JSON).

---

## Nowe teksty (do Sanity; neutralne płciowo, bez powtórzeń)

| Klucz (propozycja) | Treść | Punkt |
|---|---|---|
| `account.lessons.toBookTitle` | Do umówienia | 1.1b |
| `account.lessons.rulesToggle` | Zasady lekcji | 1.2 |
| `account.tutorCancelled.title` | Czekają na Twój wybór | 1.3b |
| `account.tutorCancelled.reasonTutor` | Lektor odwołał lekcję {date} | 1.3b |
| `account.tutorCancelled.reasonAbsent` | Lektora nie było na lekcji {date} | 1.3b |
| `lessonHistory.details` | Szczegóły | 1.4b |
| `account.level.change` | Zmień poziom | 1.6 |
| `admin.balance.details` | Szczegóły salda (transze i historia zmian) | 4.1b |
| `admin.schedule.toCalendar` | Akcje w Kalendarzu | 5.2 |
| `admin.calendar.change` | Zmień termin | 4.3a |

Tam, gdzie da się użyć istniejącego klucza (np. „Zmień termin” u kursanta, „Odbyta (rozlicz teraz)”), nie dodaję nowego.

Przy okazji: dwa teksty mają formę zależną od płci („sam(a)”):
- `purchase.consent.booking` (checkbox na podsumowaniu pakietu) należy do zgód, więc go nie ruszam. Dopisuję go do listy dla prawnika jako „do neutralnej formy”.
- `purchase.errBookingConsent` („Zaznacz potwierdzenie, że kolejne terminy wybierzesz sam(a).”) to zwykły komunikat błędu. Proponuję: „Zaznacz potwierdzenie wyboru kolejnych terminów.”

---

## Kolejność i test

1. „Moje konto”: test na kontach Julia, Prospekt i Ewa.
2. Zakup: Ewa, pakiet 4, jeden termin, podsumowanie bez płatności.
3. Katalog i koszyk: Ewa; zakup jednego podcastu przez koszyk do strony Stripe, bez płacenia.
4. Karta kursanta, pulpit, Kalendarz, Zgłoszenia: admin, karta Oli; zmiana terminu i „Odbyta” z Kalendarza.
5. Sanity: martwe pola, `copy-check`, `sanity:stats`.
6. `tsc`, build, wdrożenie na workers.dev (za Twoją zgodą), krótki raport. Nakładka audytu może wtedy posłużyć do sprawdzenia, czy każdy punkt jest wdrożony.
