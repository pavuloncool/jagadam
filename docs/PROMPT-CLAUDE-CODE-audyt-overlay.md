# Nakładka audytowa: audyt UI na żywych ekranach (review → comment → implement)

Prompt dla Claude Code. Działamy w trzech fazach. **W fazie 1 nie piszesz kodu ani nie zmieniasz plików poza raportem.**

---

## Cel

Właściciel (projektant produktu) ma zobaczyć ustalenia z `docs/AUDYT-UI.md` na działających ekranach Jagadam, zalogowany na kontach testowych:
- element, którego dotyczy punkt audytu, ma ramkę i plakietkę z numerem (`1.1a`, `4.3b`…) oraz typem zmiany: **usuń / połącz / zwiń / skróć / pytanie**;
- po kliknięciu plakietki widać treść propozycji z audytu;
- przełącznik **„przed / po”** chowa elementy do usunięcia i zwija elementy do schowania, czyli pokazuje ekran po zmianach bez zmiany kodu aplikacji;
- panel boczny listuje punkty dla bieżącego URL-a, w tym te, których elementu nie znaleziono na ekranie; przy każdym punkcie **TAK / NIE / uwaga**;
- decyzje dają się wyeksportować do pliku, z którego potem wdrażasz audyt.

Narzędzie ma być **wielokrotnego użytku w innych projektach** (inne strony, inne frameworki, teksty nie zawsze z Sanity). Jagadam jest pierwszym użytkownikiem, nie jedynym.

---

## Założenia projektowe (do weryfikacji w fazie 1)

1. **Rdzeń niezależny od projektu:** jeden skrypt w czystym TS/JS (np. web component z Shadow DOM, żeby style nakładki nie mieszały się ze stroną i odwrotnie), bez Reacta i bez zależności od kodu Jagadam. Wejście: plik audytu w JSON. Wyjście: plik decyzji w JSON.
2. **Wspólny format audytu** (`audit.json`), który w przyszłości każdy audyt (także robiony przez Claude Code) generuje obok wersji `.md`. Szkic:
   ```json
   {
     "id": "jagadam-ui-2026-12-04",
     "source": "docs/AUDYT-UI.md",
     "points": [
       {
         "id": "1.1a",
         "route": "/konto",
         "action": "remove",
         "title": "Znika „Każda lekcja trwa 50 minut.”",
         "body": "…treść propozycji…",
         "variant": null,
         "anchors": [
           { "type": "copyKey", "value": "account.lessonsDuration" },
           { "type": "text", "value": "Każda lekcja trwa 50 minut." },
           { "type": "selector", "value": "#lekcje .summary" }
         ],
         "requiresState": "kursant z pakietem i prezentem (Julia)"
       }
     ]
   }
   ```
   `action`: `remove` | `merge` | `collapse` | `shorten` | `move` | `question`. `anchors` to lista strategii od najpewniejszej; rdzeń próbuje po kolei.
3. **Strategie kotwiczenia (adaptery):**
   - `selector`: zwykły selektor CSS (każdy projekt);
   - `text`: dopasowanie widocznego tekstu, z normalizacją białych znaków i placeholderów `{date}`, `{n}` (każdy projekt, bez zmian w kodzie);
   - `copyKey`: w Jagadam klucz tekstu z Sanity. Sprawdź dwie drogi: (a) atrybut `data-copy-key` dodawany przez warstwę tekstów **tylko w trybie deweloperskim**, (b) dekodowanie stegi z Sanity w draft mode (Presentation Tool już ją włącza dla „Tekstów stron”), co mogłoby dać klucz bez zmian w komponentach. Oceń, która jest pewniejsza i tańsza.
4. **Ładowanie:** tylko lokalnie albo tylko dla roli `admin`, nigdy dla kursanta, i nie w buildzie produkcyjnym, jeśli da się tego uniknąć. Opcje do porównania: `?audyt=1` + skrypt w layoucie za warunkiem `NODE_ENV`; bookmarklet, który wstrzykuje skrypt do dowolnej strony (najbardziej przenośny); rozszerzenie przeglądarki (najmniej preferowane).
5. **Zapis decyzji:** domyślnie `localStorage` + przycisk „Eksportuj” (plik `audit-decisions.json` i opcjonalnie markdown do wklejenia). Opcjonalny adapter zapisu do pliku przez lokalny endpoint deweloperski, jeśli to tanie na vinext; bez wymagania serwera w rdzeniu.
6. **Miejsce kodu:** najpierw `tools/audit-overlay/` w repo Jagadam, bez importów z `lib/` i `app/`. Później wydzielenie do osobnego repo albo paczki npm. Oceń, czy od razu nie zacząć w osobnym repo.

---

## Faza 1: REVIEW (teraz)

Zbadaj repo i audyt. Nie zmieniaj kodu. Wynik zapisz w `docs/REVIEW-audyt-overlay.md`:

1. **Pokrycie audytu.** Dla każdego punktu z `docs/AUDYT-UI.md`: route, typ akcji, proponowana kotwica (klucz Sanity, tekst albo selektor) i czy da się go pokazać na ekranie. Osobno wypisz punkty, których nie da się pokazać jako „po” (np. 4.1a „dwie sekcje łączą się w jedną”, 5.2 „akcje tylko w Kalendarzu”, 6.1 „martwe pola w Sanity”), i zaproponuj, jak je oznaczyć (np. tylko ramka i opis).
2. **Weryfikacja audytu.** Audyt powstał z kodu, nie z ekranów. Wypisz punkty, których tekst albo klucz nie istnieje w kodzie albo w `copy*-pl`, oraz klucze z listy „martwych” (rozdz. 6), które jednak są gdzieś używane.
3. **Kotwiczenie w Jagadam:** jak dziś tekst z Sanity trafia do DOM (plik, funkcja), czy `data-copy-key` da się dodać w jednym miejscu, czy stega w draft mode niesie klucz i czy działa poza Presentation Tool. Rekomendacja z uzasadnieniem.
4. **Stany testowe:** które punkty wymagają konkretnego stanu konta (pakiet + prezent, lekcja odwołana przez lektora, zamówienie specjalne „gotowe 1 z 3”, 6 umówionych lekcji itd.), czy obecne konta testowe go mają i czego brakuje. Bez tworzenia danych w tej fazie.
5. **Ładowanie i bezpieczeństwo:** porównanie opcji z założenia 4, jak zagwarantować, że nakładka nie trafi do kursanta, i wpływ na build Workers.
6. **Zasady z CLAUDE.md.** Zasada nr 2 wymaga, by cały tekst widoczny dla użytkownika był w Sanity. Nakładka to narzędzie deweloperskie dla właściciela, a nie część produktu, i ma działać w projektach bez Sanity. Proponuję wyjątek: etykiety nakładki w kodzie narzędzia (PL, z możliwością podmiany słownika). Potwierdź albo zaproponuj inaczej. Zasada nr 1 (minimalny UI) nie dotyczy nakładki z tego samego powodu; potwierdź, że nakładka nie zmienia CSS aplikacji.
7. **Format `audit.json`:** uwagi do szkicu powyżej. Czego brakuje, żeby ten sam format obsłużył audyt innego projektu (inne trasy, trasy z parametrem jak `/admin/uzytkownicy/[id]`, wiele stanów jednego ekranu).
8. **Plan wdrożenia** w krokach z kryterium odbioru każdego kroku i szacunkiem pracy, oraz **pytania do właściciela**: tylko te, na które nie da się odpowiedzieć z kodu.

Raport krótki: ustalenia, rekomendacje, pytania. Bez opisu kroków pośrednich.

---

## Faza 2: COMMENT

Właściciel wpisuje uwagi i decyzje bezpośrednio w `docs/REVIEW-audyt-overlay.md` (przy numerach punktów albo w sekcji „Decyzje właściciela” na końcu). Nie zaczynasz fazy 3 bez tych decyzji. Jeśli uwagi zmieniają zakres, aktualizujesz plan w tym samym pliku i czekasz na akceptację.

---

## Faza 3: IMPLEMENT (po akceptacji planu)

Wdrażasz według zaakceptowanego planu, krok po kroku:
1. Rdzeń nakładki w `tools/audit-overlay/` (albo tam, gdzie zdecyduje właściciel) z adapterami `selector` i `text`.
2. Adapter Jagadam (`copyKey`) i ładowanie tylko dla admina / lokalnie.
3. `docs/audyt-ui.json` wygenerowany z `docs/AUDYT-UI.md` (wszystkie punkty, z kotwicami z fazy 1).
4. Przełącznik „przed / po”, panel boczny, eksport decyzji.
5. `tools/audit-overlay/README.md`: jak podpiąć narzędzie w innym projekcie (format audytu, adaptery, ładowanie). Krótko.

**Scenariusz testowy:**
- Admin otwiera `/konto` jako Julia (pakiet + prezent) z włączoną nakładką: widzi plakietki punktów 1.1–1.8, które dotyczą stanu konta; punkty bez znalezionego elementu są w panelu oznaczone „nie znaleziono na ekranie”.
- „Po” chowa elementy z `remove`, zwija elementy z `collapse`; „przed” przywraca ekran bez przeładowania.
- Decyzje TAK / NIE / uwaga przetrwają przeładowanie strony i przejście na inny ekran; eksport daje plik z decyzjami dla wszystkich punktów.
- Zalogowany kursant (rola inna niż `admin`) i build produkcyjny: nakładki nie ma, skrypt się nie ładuje.
- Nakładka nie zmienia wyglądu strony, gdy jest wyłączona; nie wpływa na `npm run sanity:stats` (zero nowych pól w Sanity).
- Ten sam rdzeń, bez adaptera `copyKey`, działa na dowolnej stronie przez bookmarklet albo wstrzyknięty skrypt, z `audit.json` używającym tylko `text` i `selector`.

Po wdrożeniu: krótki raport, co zrobione i jak przetestować. Audytu UI w tej fazie **nie wdrażasz**; to osobne zadanie po decyzjach właściciela w nakładce.
