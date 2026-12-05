# Review: nakładka audytowa (faza 1)

Do: `docs/PROMPT-CLAUDE-CODE-audyt-overlay.md`, audyt `docs/AUDYT-UI.md`. Stan na 4.12.2026. Kodu nie zmieniałem.
Decyzje wpisz przy numerach (**TAK / NIE / uwaga**) albo w sekcji „Decyzje właściciela” na końcu.

---

## Najważniejsze w skrócie

1. **Audyt zgadza się z kodem.** Wszystkie 45 „martwych” kluczy z rozdz. 6 naprawdę nie są używane (żaden nie jest składany dynamicznie), a poza tą listą martwych kluczy nie ma. Wszystkie cytaty z rozdz. 1–5 mają swoje pole w `copy*-pl`. Trzy rozbieżności opisuję w p. 2.
2. **Audyt w kilku miejscach dodaje teksty** („Zmień poziom”, „Do umówienia”, „Czekają na Twój wybór”, „Szczegóły salda…”). To nowe pola w Sanity, mimo zasady „niczego nie dodajemy”.
3. **Pokazać „po” da się dla około 2/3 punktów.** Połączenia sekcji (1.1b, 1.3b, 4.1a) i przeniesienia (1.7a, 5.2) nakładka tylko obrysuje ramką i opisze, bo nowego układu nie umie zbudować.
4. **Kotwica `copyKey`:** proponuję własny znacznik w `getT` (`lib/sanity.ts`), jedno miejsce w kodzie, działa na opublikowanych tekstach i na workers.dev. Stega z draft mode też niesie klucz, ale wymaga trybu podglądu i pokazuje szkice zamiast tekstów opublikowanych.
5. **Ładowanie:** nakładka ma działać, kiedy jesteś zalogowany jako Julia, więc sprawdzanie roli w sesji odpada. Proponuję podpisane ciasteczko „tryb audytu”, które włącza admin, a w innych projektach bookmarklet.
6. **Stany testowe są na workers.dev, nie lokalnie.** Lokalna baza ma stare stany. Braki opisuję w p. 4.

---

## 1. Pokrycie audytu

Legenda kotwic: **K** klucz Sanity (`copyKey`), **T** tekst, **S** selektor. Pokaz „po”: **ukryj**, **zwiń** (element schowany, na jego miejscu pasek „▸ zwinięte”), **skreśl** (część tekstu przekreślona, bo jest w jednym stringu z tekstem, który zostaje), **ramka** (tylko obrys i opis).

| Pkt | Route | Akcja | Kotwica | „Po” |
|---|---|---|---|---|
| 1.1a | `/konto` | shorten | K `account.lessons.summary` + T „Każda lekcja trwa 50 minut.” | skreśl |
| 1.1b | `/konto` | merge | K `account.lessons.sourceLine`, `account.extension.title`, `account.extension.line`, `account.extension.hint` | ramka; `extension.hint` ukryj |
| 1.1c | `/konto` | remove + move | K `account.offers.lessons` (ukryj), `account.lessons.windowPending` (ramka) | ukryj + ramka |
| 1.2 | `/konto` | remove (wariant: collapse) | K `account.lessons.lateNote`, `account.lessonsHint` | ukryj / zwiń wg wariantu |
| 1.3a | `/konto` | remove | K `account.lessons.summaryCancelled` | ukryj |
| 1.3b | `/konto` | merge | K `account.tutorCancel.cancelTitle`, `account.tutorCancel.absentTitle` | ramka |
| 1.3c | `/konto` | shorten | K `account.tutorCancel.cancelChoose` / `absentChoose` + T „Lekcja nie przepada… za tę lekcję.” | skreśl |
| 1.4a | `/konto?lekcje=historia` | remove | K `history.title` | ukryj |
| 1.4b | `/konto?lekcje=historia` | collapse | S lista zdarzeń w `LessonHistory.tsx` (K `history.event.*`) | zwiń |
| 1.5 | `/konto` | remove | S lista gotowych podcastów w sekcji zamówień (pod K `account.offers.ready`) | ukryj |
| 1.6 | `/konto` | collapse | S formularz poziomu (K `account.level.change`), K `account.level.note` | zwiń |
| 1.7a | `/konto` | remove + move | S opis w `PodcastCard`, K `podcast.id` | opis ukryj, numer ramka |
| 1.7b | `/konto` | question | K `account.withdraw.link` | ramka |
| 1.8 | `/konto`, `/admin`, `/admin/uzytkownicy/:id` | remove | K `account.lessons.pending`, `admin.home.requestsTitle`, `admin.schedule.cancelRequest`, `admin.schedule.summary` (część „prośby czekające”) | ukryj / skreśl |
| 2.1 | `/podcasty` | remove | K `catalog.yours`, `catalog.buyMoreIntro` + S sekcja | ukryj |
| 2.2 | `/podcasty` | question | K `catalog.buy` | ramka |
| 3.1 | `/zakup/:product` (krok podsumowania) | remove | K `purchase.restInBalance` | ukryj |
| 3.2 | `/zakup/:product` | shorten | K `purchase.rules` + T „Lekcje z zakupu umawiasz w ciągu 12 tygodni…(raz na 12 tygodni).” | skreśl |
| 3.3 | `/zakup/:product` (krok 2) | shorten | K `purchase.slotsHint` + T „Każda lekcja to jedno spotkanie…” i „Pierwszą lekcję…później.” | skreśl |
| 4.1a | `/admin/uzytkownicy/:id` | merge | K `admin.schedule.summary`, `admin.lessons.balance` (drugie wystąpienie) | ramka + skreśl „prośby czekające” |
| 4.1b | `/admin/uzytkownicy/:id` | collapse | K `admin.grants.title`, `admin.ledger.title` + S sekcje | zwiń |
| 4.1c | `/admin/uzytkownicy/:id` | remove | K `admin.grants.hint` | ukryj |
| 4.2 | `/admin/uzytkownicy/:id` | = 4.1b | jak 4.1b | — (tylko odsyłacz w panelu) |
| 4.3a | `/admin/uzytkownicy/:id` | collapse | K `admin.schedule.update` + S pole daty | zwiń |
| 4.3b | `/admin/uzytkownicy/:id` | question | K `admin.schedule.complete` | ramka |
| 4.3c | `/admin/uzytkownicy/:id` | question | K `admin.lessons.useSubmit` | ramka |
| 4.3d | `/admin/uzytkownicy/:id` | shorten | K `admin.schedule.cancelScheduled` | skreśl dopisek w nawiasie |
| 4.4 | `/admin/uzytkownicy/:id` | remove | K `admin.schedule.cancelRequest` + S karta prośby | ukryj |
| 5.1 | `/admin` | remove | K `admin.home.scheduledTitle`, `admin.home.requestsTitle`, `admin.home.studioHint` + S sekcje | ukryj |
| 5.2 | `/admin/uzytkownicy/:id` | move | K `admin.calendar.noShow`, `admin.schedule.cancelScheduled` | ramka (ewentualnie ukryj przyciski) |
| 5.3 | `/admin/kalendarz` | remove | K `admin.calendar.lateHint` | ukryj |
| 5.4 | `/admin/zgloszenia` | remove | K `admin.claims.hint` | ukryj |
| 6.1 | — (Studio) | remove | 45 kluczy, bez elementu na ekranie | tylko panel |

**Nie da się pokazać jako „po”** (tylko ramka i opis, w panelu oznaczone „pokaz uproszczony”): 1.1b, 1.3b, 4.1a (łączenie sekcji w nowy układ), 1.7a (numer w linii tytułu), 5.2 (akcje tylko w Kalendarzu: można ukryć przyciski, ale link do Kalendarza, który ma je zastąpić, nie istnieje), 2.2, 1.7b, 4.3b, 4.3c (pytania). 6.1 nie ma ekranu: panel pokazuje go w grupie „Poza ekranem” na każdej stronie.

---

## 2. Weryfikacja audytu

- **Martwe klucze (rozdz. 6):** 45/45 potwierdzone. Żaden nie jest użyty dosłownie, w `?ok=`/`?error=` ani przez składanie `t(\`prefiks.${…}\`)`. Spoza listy martwych kluczy nie ma (sprawdzone wszystkie 885 kluczy z `copyFields.ts`).
- **1.8 potwierdzone:** żaden kod nie tworzy `lesson_requests` ze statusem `new` (tylko `held` i `scheduled`). Lokalnie Julia i Magda mają jeszcze stare wiersze `new`, więc tam komunikat widać.
- **1.1a:** „Każda lekcja trwa 50 minut.” to koniec stringu `account.lessons.summary`, nie osobny tekst. Wdrożenie = skrócenie tego pola, nie usunięcie.
- **1.3c:** te same teksty są w czterech polach (`cancelChoose`, `absentChoose` i dwa warianty `…NoRefund`). Audyt wymienia jeden; skrócić trzeba wszystkie cztery.
- **3.2:** zdanie o 12 tygodniach jest w środku `purchase.rules`, razem z zasadami, które zostają. Znowu: skrócenie pola.
- **1.7a:** opis podcastu renderuje wspólny `PodcastCard`, którego używa też katalog. Usunięcie opisu tylko na koncie wymaga parametru komponentu, nie zmiany w Sanity.
- **Nowe teksty, które audyt wprowadza** (wbrew „niczego nie dodajemy”): „Zmień poziom” (1.6), nagłówek „Do umówienia” i przycisk „Umów lekcję” pod listą (1.1b), „Czekają na Twój wybór” + dwa nowe wiersze powodu (1.3b), „szczegóły” (1.4b), „Szczegóły salda (transze i historia zmian)” (4.1b), link do Kalendarza (5.2), „Zasady lekcji” jako zwijany blok (1.2, wariant). Każdy to nowe pole w `copyFields.ts`.
- **Drobne:** w audycie przycisk to „Przedłuż o 2 tygodnie”; w Sanity jest szablon „Przedłuż o {weeks} tygodnie” (kotwica tekstowa musi przyjąć placeholder). 4.2 to w praktyce ten sam ruch co 4.1b, a 4.4 ten sam co 1.8. W nakładce będą powiązane, żeby nie decydować dwa razy.

---

## 3. Kotwiczenie w Jagadam

**Jak tekst trafia do DOM:** każda strona (serwerowa) woła `getT()` z `lib/sanity.ts`. `t(key, vars)` zwraca zwykły string (`interpolate(pick(rows.get(key)))`), który ląduje jako węzeł tekstowy albo atrybut. Komponenty klienckie dostają gotowe stringi przez `getStrings()` (to samo `getT`). Nie ma komponentu `<Copy>`, więc atrybutu `data-copy-key` **nie da się dodać w jednym miejscu**: wymagałoby zmiany kilkuset wywołań `t()`.

**Stega w draft mode:** działa już dziś. `loadStrings(preview)` pobiera szkice z `stega: { enabled: true }`, a każdy string niesie niewidoczny znacznik z linkiem do Studio (`…;path=accountLessonsSummary`). Nazwę pola zamienia na klucz `COPY_INDEX`. Draft mode włącza `/api/draft-mode/enable` z sekretem Presentation Tool; ciasteczko powinno działać także poza ramką Studio (nie sprawdzałem). Minusy: pokazuje **szkice**, nie wersję opublikowaną; włącza `VisualEditing` z własnymi nakładkami Sanity (konflikt kliknięć); wymaga wejścia przez Studio.

**Rekomendacja: własny znacznik w `getT`.** W trybie audytu (p. 5) `t()` dokleja do wyniku niewidoczny znacznik w tym samym formacie co Sanity (`@vercel/stega`, już jest w `node_modules`, `vercelStegaCombine(text, { key })`). To jedna zmiana w jednej funkcji, działa na tekstach opublikowanych, lokalnie i na workers.dev, bez Studio. Nakładka ma jeden adapter **`stega`**, który rozumie oba warianty (nasz `{key}` i `href` Sanity → `path` → klucz). W innym projekcie z Sanity zadziała od razu w draft mode; w projekcie bez Sanity zostają `text` i `selector`.
Ryzyko: znacznik trafia też do atrybutów (`placeholder`, `title`, tekst okna potwierdzenia) i do wartości porównywanych w kodzie. Draft mode ma ten sam problem i dziś działa, ale w kroku 2 sprawdzę formularze zakupu i potwierdzenia.

---

## 4. Stany testowe

Bogate stany są **na workers.dev** (baza zdalna). Lokalna baza ma stare dane (np. `package_continuation`, prośby `new`).

| Potrzebny stan | Punkty | Konto (workers.dev) | Braki |
|---|---|---|---|
| Pakiet + prezent, wolne lekcje, przedłużenie | 1.1a–b, 1.2 | Julia (3 wolne z zakupów do 24.02, prezent 2 do 25.02) | brak umówionej lekcji w przyszłości (zakładka „Nadchodzące” pusta) |
| Odwołana przez lektora **i** lektor nieobecny naraz | 1.3a–c | Julia ma 1 × `tutor_absent` | brak drugiej, `cancel_reason = tutor` |
| Historia z dziennikiem zdarzeń | 1.4 | Julia (odbyte, przepadła, przywrócone) | — |
| Zamówienie specjalne „gotowe X z Y” | 1.1c, 1.5 | Prospekt (oferty: 2 i 4 podcasty na zamówienie) | do sprawdzenia, czy któraś ma część gotowych |
| Konto z zadeklarowanym poziomem | 1.6 | każde | — |
| Prośba `new` | 1.8, 4.4, 5.1 | nikt na workers.dev | tylko lokalnie (Julia, Magda) albo pomijamy, bo to i tak martwy kod |
| Zakup pakietu, krok podsumowania z 1 z 4 terminów | 3.x | dowolne konto z poziomem | bez danych, wystarczy przejść kroki bez płatności |
| 6 umówionych lekcji | 4.3a, 5.2 | Ola (5 umówionych) | wystarczy |
| Katalog z posiadanymi i nieposiadanymi | 2.1–2.2 | Julia | — |

W fazie 3 dopiszę brakujące stany (druga odwołana lekcja Julii, umówiona przyszła lekcja) po Twojej zgodzie, bo to zapis w bazie zdalnej.

---

## 5. Ładowanie i bezpieczeństwo

Problem: audyt oglądasz **jako Julia**, więc warunek „rola `admin` w sesji” nie zadziała.

| Opcja | Plus | Minus |
|---|---|---|
| `?audyt=1` + warunek `NODE_ENV` | zero ryzyka na produkcji | działa tylko lokalnie, a stany są na workers.dev |
| **Podpisane ciasteczko trybu audytu** (włącza admin w `/admin`, HMAC z `BETTER_AUTH_SECRET`, zostaje po przelogowaniu na Julię, wygasa po 8 h) | działa na workers.dev jako dowolny kursant; kursant ciasteczka nie podrobi | kod nakładki w bundlu Workera (~30–40 KB, serwowany tylko z ważnym ciasteczkiem) |
| Bookmarklet ładujący skrypt | najbardziej przenośny, zero kodu w aplikacji | brak `copyKey` bez zmian w aplikacji; skrypt z `http://localhost` na stronie https może zablokować Private Network Access w Chrome (do sprawdzenia) |
| Rozszerzenie | — | najwięcej pracy, zgodnie z promptem odpada |

**Rekomendacja:** dla Jagadam ciasteczko. Layout dokłada `<script src="/api/audit/overlay.js">` tylko przy ważnym ciasteczku; route zwraca 404 bez niego; `getT` dokleja znaczniki tylko wtedy. Plik audytu i nakładka idą z tego samego route'u (import `?raw` w Vite). Wyłączona nakładka nie zostawia w HTML nic. W innych projektach: bookmarklet (wariant z wklejeniem w konsolę jako zapasowy) i wczytanie `audit.json` z dysku przyciskiem w panelu, więc rdzeń nie potrzebuje serwera.
Jeśli wolisz, żeby kod nakładki w ogóle nie trafił do bundla produkcyjnego: tylko lokalnie (`import.meta.env.DEV`), ale wtedy trzeba odtworzyć stany w lokalnej bazie.

---

## 6. Zasady z CLAUDE.md

- **Zasada nr 2 (teksty w Sanity):** potwierdzam wyjątek. Nakładka to narzędzie deweloperskie, nie produkt, i ma działać bez Sanity. Etykiety w kodzie narzędzia (słownik PL, podmienialny). Proponuję dopisać ten wyjątek jednym zdaniem w CLAUDE.md, zasada 2.
- **Zasada nr 1 (minimalny UI):** nie dotyczy nakładki. Style tylko w Shadow DOM; na stronie aplikacji nakładka niczego nie zmienia, gdy jest wyłączona. Gdy jest włączona: ramki rysuje w swojej warstwie (pozycjonowane nad elementami, bez dotykania ich stylów), a przekreślenia przez CSS Custom Highlight API (bez zmiany DOM). Jedyna ingerencja w DOM aplikacji to tryb „po”: atrybut `hidden` na elementach do ukrycia, cofany przy „przed”.
- **Sanity:** zero nowych pól, `sanity:stats` bez zmian.

---

## 7. Format `audit.json`: uwagi do szkicu

1. **Wiele miejsc jednego punktu:** `route` + `anchors` → `targets: [{ route, query?, anchors, show }]` (1.8 jest na trzech ekranach, 1.1b ma cztery elementy z różnym pokazem).
2. **Trasy z parametrem i stan w query:** wzorzec `/admin/uzytkownicy/:id`, `/zakup/:product`, plus `query: { lekcje: "historia" }` dla zakładek; opcjonalnie `step` dla kroków formularza (zakup).
3. **Pokaz „po” osobno od akcji:** `show: "hide" | "collapse" | "strike" | "frame"`. `action` mówi, co zmienimy w kodzie, `show`, co umie nakładka (merge → `frame`).
4. **Część tekstu:** kotwica `{ type: "text", value, within?: copyKey }` zaznacza fragment w elemencie znalezionym po kluczu; placeholdery `{n}` jako wildcard.
5. **Powiązania:** `group` (1.1), `sameAs` (4.2 → 4.1b, 4.4 → 1.8), `dependsOn` (1.5 → 1.1c), `variants: [{ id, title, show }]` (1.2, 5.2), `kind: "business"` dla pytań bez rekomendacji (2.2).
6. **Stan:** `requiresState` jako `{ id, label }` ze słownika `states` na poziomie pliku (jeden opis stanu, wiele punktów), żeby panel mógł pokazać „ten punkt wymaga stanu X”.
7. **Skutki dla tekstów:** `copyKeys: { remove: [], edit: [], add: [] }`, żeby z decyzji od razu wynikała lista zmian w Sanity (także nowe pola z p. 2).
8. **Wersja:** `version` + `hash` treści punktów; plik decyzji zapisuje hash, a nakładka ostrzega, gdy audyt zmienił się po decyzji.
9. **Plik decyzji:** `{ auditId, auditHash, decisions: { "1.1a": { decision: "yes" | "no" | null, variant?, note, at, url } } }` + eksport markdown w formacie „1.1a TAK — uwaga”.

---

## 8. Plan wdrożenia

| Krok | Co | Kryterium odbioru | Praca |
|---|---|---|---|
| 1 | Rdzeń w `tools/audit-overlay/`: web component (Shadow DOM), adaptery `selector` i `text`, ramki i plakietki, panel z listą punktów i „nie znaleziono”, TAK/NIE/uwaga w `localStorage`, eksport JSON + MD, wczytanie `audit.json` z dysku, bookmarklet | działa na dowolnej stronie (np. przykładowy HTML w `tools/audit-overlay/demo/`) z audytem tylko z `text`/`selector` | ~1 dzień |
| 2 | „Przed / po”: `hide`, `collapse`, `strike`, `frame`; MutationObserver ponawia po nawigacji React | przełączanie bez przeładowania, „przed” = ekran jak bez nakładki | ~0,5 dnia |
| 3 | Jagadam: adapter `stega`, znacznik w `getT`, podpisane ciasteczko (przełącznik w `/admin`), route `/api/audit/overlay.js`, wpis w layoucie | kursant bez ciasteczka: brak skryptu i znaczników w HTML; admin → Julia: plakietki z kluczami | ~0,5 dnia |
| 4 | `docs/audyt-ui.json` z wszystkimi punktami i kotwicami z p. 1; dopisanie brakujących stanów testowych (za Twoją zgodą) | `/konto` jako Julia: punkty 1.1–1.8 obecne albo oznaczone „nie znaleziono” z powodem stanu | ~0,5 dnia |
| 5 | `tools/audit-overlay/README.md`, wyjątek w CLAUDE.md, test scenariusza z promptu (w tym `npm run sanity:stats` bez zmian) | scenariusz z promptu przechodzi | ~0,25 dnia |

Razem ok. 2,5–3 dni pracy. **Osobne repo:** na razie nie. Rdzeń bez importów z `lib/` i `app/` w `tools/audit-overlay/` z własnym `package.json`; wydzielenie, gdy drugi projekt go użyje. Format `audit.json` opiszę w README jako niezależny od Jagadam.

---

## Pytania do właściciela

1. **Gdzie oglądasz audyt:** workers.dev (tam są stany testowe) czy lokalnie? Od tego zależy, czy kod nakładki trafi do bundla Workera (ciasteczko) czy zostaje tylko w dev.
2. **Kod nakładki w bundlu produkcyjnym** (serwowany tylko adminowi przez ciasteczko): akceptujesz?
3. **Brakujące stany na workers.dev** (druga lekcja Julii odwołana przez lektora, przyszła umówiona lekcja Julii): mogę je dopisać w kroku 4?
4. **Nowe teksty z audytu** (p. 2, „Zmień poziom”, „Do umówienia”…): akceptujesz, że audyt jednak coś dodaje, czy mam szukać wersji bez nowych tekstów?
5. **Wyjątek od zasady nr 2** dla narzędzi deweloperskich: dopisać w CLAUDE.md?

---

## Decyzje właściciela (4.12.2026)

1. Audyt oglądamy **na workers.dev**, bo tam są stany testowe.
2. Kod nakładki może być w bundlu Workera, ale **kursant nie może go zobaczyć**: skrypt i znaczniki tylko przy ważnym ciasteczku trybu audytu, które włącza admin.
3. Brakujące stany na workers.dev: dopisać, **jeśli są wymagane**.
4. Nowe teksty z audytu: akceptowane, **o ile są mniej redundantne i neutralne płciowo** (bez form typu „sam(a)”, „wybrałeś”). To samo dotyczy etykiet nakładki.
5. Wyjątek od zasady nr 2 dla narzędzi deweloperskich: **dopisać w CLAUDE.md**.

Zakres planu bez zmian, więc zaczynam fazę 3.
