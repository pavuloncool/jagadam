# Prompt dla Claude Code: Etap 11 (automatyczna akceptacja, anulowanie do portmonetki, okno 12 tygodni, poprawki zwrotów, spóźnienie kursanta)

Numer 11, bo Etap 10 w `CLAUDE.md` to już „lekcja do podcastu i podcast przy rezerwacji” (2.12.2026).

Pracujesz w repo Jagadam (`/Users/pa/projects/jagadam`). Najpierw przeczytaj `CLAUDE.md` (Etapy 7–10, rozdz. 8 i 10), `docs/INSTRUKCJA.md` oraz `lib/bookings.ts`, `lib/refunds.ts`, `lib/validity.ts`, `lib/calendar.ts`, `lib/lessons.ts`, `app/admin/kalendarz/*`, `app/admin/uzytkownicy/[id]/actions.ts`, `app/(site)/konto/page.tsx`. Zasady nadrzędne z `CLAUDE.md` obowiązują (teksty w Sanity, idempotentne webhooki, sekrety tylko w Cloudflare, minimalny UI). Raportuj tylko zmiany i wyniki.

Ten prompt **zastępuje** decyzje z `CLAUDE.md` tam, gdzie się różnią (akceptacja w 24 h, anulowanie 24 h, okno 4/8 tygodni). Po wdrożeniu zaktualizuj `CLAUDE.md` i `docs/INSTRUKCJA.md`. Pytania z sekcji „Do ustalenia” zadaj właścicielowi **przed** kodem danej części, nie zgaduj.

Podstawa: decyzje właściciela z 3.12.2026. To nie jest porada prawna; regulamin i zgody do przeglądu przez prawnika przed startem publicznym.

---

## Reguły w skrócie (prostym językiem, dla właściciela)

- **Kupujesz pakiet i rezerwujesz co najmniej pierwszą lekcję** (możesz od razu więcej, do wszystkich). Po zapłacie termin jest od razu potwierdzony (bez czekania na lektora). Kolejne lekcje czekają w Portmonetce; terminy wybierasz sam w „Moje konto” spośród dostępnych, w oknie 12 tygodni. Przy zakupie potwierdzasz, że to wiesz.
- **Kursant anuluje ponad 12 h przed lekcją:** pieniądze zostają, lekcja wraca do jego Portmonetki, wybiera nowy termin. Ma na to 12 tygodni od zakupu.
- **Kursant anuluje poniżej 12 h albo nie przychodzi:** lekcja przepada i liczy się jak odbyta. Pieniądze zostają u Jagadam. Traci tylko tę jedną lekcję, resztę pakietu używa normalnie. Wyjątek: Ty możesz przywrócić lekcję (choroba, siła wyższa).
- **Kursant się spóźnia:** lekcja kończy się o planowanej godzinie, spóźnienia się nie odrabia. Lektor czeka 10 minut; kto dołączy w tym czasie, ma lekcję skróconą (i zużytą). Po 10 minutach lektor może zakończyć oczekiwanie, a lekcja przepada jak przy nieobecności. Wyjątki tylko przyciskiem „przywróć lekcję”, nie przez SMS.
- **Rozliczenie lekcji jest automatyczne.** Domyślnie 15 minut po planowanym końcu lekcji system sam rozlicza ją (lekcja zużyta, e-mail do kursanta). Ty nie musisz niczego odhaczać. Wyjątek: jeśli to Ty nie przyszedłeś albo odwołałeś lekcję, oznaczasz to przed rozliczeniem. Kursant ma 72 h na zgłoszenie, że lekcji nie było z Twojej winy.
- **Lektor odwołuje lekcję:** kursant nigdy nie traci. Wybiera nowy termin albo zwrot pieniędzy, a jego okno ważności jest wstrzymane.
- **Odstąpienie od umowy (14 dni od zakupu):** automatyczny zwrot na użytą metodę płatności za nieodbyte lekcje, proporcjonalnie. Lekcja, która przepadła, liczy się tu jak odbyta.
- **Zwrot z dobrej woli (po 14 dniach):** kursant składa wniosek, Ty decydujesz.
- **Przedłużenie okna** na prośbę kursanta: o 2 tygodnie, dla całego zakupu (nie dla pojedynczych lekcji), najwyżej raz na 12 tygodni. Plus automatyczne wstrzymanie okna, gdy winny jest Jagadam.
- **Kursant widzi te zasady przed płatnością**, przy przycisku zakupu, a nie tylko w regulaminie.

---

## 0. Decyzje właściciela (3.12.2026)

1. **Anulowanie przez kursanta:** bezpłatne do 12 h przed lekcją, potem lekcja przepada z winy kursanta, pieniądze nie wracają, a lekcja liczy się jak odbyta (`CANCEL_NOTICE_SEC` z 24 h na 12 h; zmień wszystkie teksty, e-maile, ostrzeżenia w „Moje konto” i testy). Wzór zwrotu proporcjonalnego przy odstąpieniu **nie zależy od progu** 12 h czy 24 h i zostaje bez zmian; zmieniają się tylko teksty, które podają próg (np. „anulowanie < 24 h” w `docs/INSTRUKCJA.md`, okolice linii 192).
2. **Anulowanie ≥ 12 h przed lekcją** zwraca lekcję do **Portmonetki** w „Moje konto”. Portmonetka to lekcje, a nie złotówki. Żadnego salda w PLN (ryzyko przepisów o usługach płatniczych, nie sprawdzone).
   **Definicja (obowiązuje w całym prompcie i w testach):** Portmonetka = lekcje **niezarezerwowane i niezużyte**, czyli `free` z `getLessonState` (`lib/lessons.ts`): `lesson_balance.lessons_total − lesson_balance.lessons_used − otwarte rezerwacje`. Tabela `lesson_balance` zostaje bez zmian: rezerwacja jej nie rusza, a odbycie, rozliczenie, przepadek i nieobecność robią `lessons_used + 1` (`forfeitStmts`, „Odbyta”). Skutki:
   - rezerwacja terminu z Portmonetki: Portmonetka −1 (`lessons_used` bez zmian);
   - rozliczenie, przepadek, nieobecność: `lessons_used` +1, **Portmonetka bez zmian** (lekcja była już zarezerwowana);
   - anulowanie ≥ 12 h, „przywróć lekcję”, odwołanie przez lektora bez wyboru nowego terminu: Portmonetka +1;
   - zmiana terminu: nic się nie zmienia.
3. **Odstąpienie od umowy (14 dni, art. 27 u.p.k.) zostaje bez zmian:** automatyczny zwrot w Stripe na oryginalną metodę płatności, proporcjonalnie za nieodbyte lekcje (wzór z Etapu 7), w ciągu 14 dni od oświadczenia, bez uznaniowości. Nigdy saldo zamiast zwrotu na kartę: kursant, który odstępuje, dostaje pieniądze na użytą metodę płatności, bez opcji wyboru salda (decyzja właściciela: nie komplikujemy kodu).
4. **Zwroty na kartę: trzy osobne tory, zgodne z prawem PL** (zobacz sekcję F). „Wniosek rozpatrywany indywidualnie” dotyczy wyłącznie toru 3 (dobra wola, poza ustawą). Nie wolno go stosować do toru 1 (odstąpienie) ani toru 2 (roszczenia ustawowe), bo prawa konsumenta nie zależą od uznania przedsiębiorcy.
5. **Okno ważności lekcji: 12 tygodni** dla każdego produktu z lekcjami (zamiast 4 / 8 tygodni). Wszystkie miejsca, w których jest okno zakupu (`validity.ts`, rezerwacja przy zakupie, zmiana terminu, testy, teksty). Prezent admina i oferta indywidualna: patrz „Do ustalenia” 11.
6. **Akceptacja lekcji automatyczna.** Termin wybierany z kalendarza właściciela jest z definicji zaakceptowany: po płatności rezerwacja ma od razu status `scheduled`, e-mail z potwierdzeniem do kursanta, informacja do `kontakt@`. Znika status `pending`, `approval_deadline`, e-mail „do akceptacji”, panel „Rezerwacje do akceptacji” i cron timeoutu (kolumny w D1 mogą zostać). Zostaje: trzymanie slotu 30 min na czas płatności, sprawdzanie zajętości z iCal (błąd iCal blokuje rezerwację), unikalność slotu w D1.
7. **Spóźnienie kursanta:** próg oczekiwania lektora **10 minut** (`LATE_GRACE_MIN`), lekcja kończy się o planowanej godzinie, czas spóźnienia nie jest odrabiany, wyjątki wyłącznie przez „przywróć lekcję” (sekcja H).
8. **Przedłużenie okna:** dotyczy okna całego zakupu, nie pojedynczych lekcji; najwyżej raz na 12 tygodni (sekcja C).
9. **Przy zakupie wymagana jest tylko pierwsza lekcja** (decyzja właściciela 3.12.2026: grafiki kursantów bywają bardzo ruchome, nie wymagamy rezerwacji dalej niż pierwsza lekcja). Kto chce, może dobrowolnie zarezerwować więcej terminów, od 1 do liczby lekcji zakupu (decyzja 3.12.2026). Lekcje bez terminu trafiają do Portmonetki. Jedyny nowy wymóg: przy produkcie z więcej niż jedną lekcją kursant potwierdza (checkbox), że kolejne terminy będzie wybierał sam spośród dostępnych. Ta informacja trafia też do regulaminu, sekcja „Rezerwacja lekcji”. Szczegóły: sekcja I. Zastępuje to zasadę z `CLAUDE.md` (Etap 8), że wszystkie lekcje rezerwuje się przy zakupie.

**Adresy e-mail (zgodnie z `CLAUDE.md`):** sprawy kursantów (zgłoszenie problemu po lekcji, reklamacja i alert terminu reklamacji, wniosek o zwrot z dobrej woli, odwołanie, przedłużenie) idą na `kontakt@` (`CONTACT_EMAIL`). Na `admin@` (`ADMIN_EMAIL`) idą tylko sprawy techniczne (np. nieudany zwrot z sekcji D.1).

## 1. Co zrobić

### A. Jedna ścieżka „lektor odwołuje lekcję”
Dziś akcja admina `cancelLessonRequest` (`app/admin/uzytkownicy/[id]/actions.ts`) tylko ustawia `cancelled`: bez zwrotu i bez e-maila. Zastąp ją funkcją `cancelByTutor(id, reason)` w `lib/bookings.ts` i używaj jej we wszystkich miejscach, gdzie odwołuje lekcję lektor lub admin (karta kursanta, `/admin/kalendarz`, nieobecność lektora):
- uruchamiana także automatycznie, gdy w chwili potwierdzenia płatności (webhook) ponowne pobranie iCal **bez cache** pokazuje, że termin jest już zajęty, albo blokada slotu wygasła i termin zajął ktoś inny; wtedy rezerwacja nie jest akceptowana automatycznie, a kursant dostaje wybór jak niżej (ryzyko limitu CPU w webhooku: „Do ustalenia” 13);
- zawsze e-mail do kursanta (nowy szablon w Sanity) i `syncSoon()`;
- kursant dostaje **wybór** w „Moje konto”: nowy termin (bez limitu wyborów po odwołaniu przez lektora, okno zawieszone na czas wyboru) albo zwrot pieniędzy; samo saldo nie może być narzucone, gdy lekcji nie ma z winy Jagadam;
- zwrot pieniędzy po wyborze: patrz „Do ustalenia” 5.

### B. Zmiana terminu
Po akceptacji automatycznej zmiana terminu przez kursanta nie wymaga zgody lektora (nowy termin z wolnych slotów, te same reguły kalendarza). Zmiana najpóźniej 12 h przed lekcją. Zmiana nie rusza salda ani Portmonetki (lekcja zostaje przypisana). Usuń `decideReschedule`, `reschedule_to` itd. po migracji danych („Do ustalenia” 12).
**Limit zmian terminu czeka na odpowiedź właściciela** („Do ustalenia” 2). „Bez limitu” z sekcji A dotyczy tylko wyboru nowego terminu po odwołaniu przez lektora, nie zwykłej zmiany terminu przez kursanta.

### C. Okno ważności i przedłużenie
- Okno 12 tygodni od zakupu.
- **Gdzie jest okno w kodzie:** okno zakupu to `expires_at` transzy `lesson_grants` z `purchase_id` tego zakupu (wstawianej w `lib/purchases.ts`). Przedłużenie i wstrzymanie zmieniają `expires_at` **wszystkich transz danego zakupu** (`UPDATE lesson_grants SET expires_at = … WHERE purchase_id = ?`), nigdy pojedynczych rezerwacji ani transz innych zakupów. Nie przechowuj osobnej daty końca okna na zakupie ani na lekcji.
- **Uwaga:** `allocateGrants` (`lib/validity.ts`) przydziela zużyte i umówione lekcje łącznie ze wszystkich transz kursanta, od najwcześniej wygasającej, a nie per zakup. Po przedłużeniu jednego zakupu kolejność transz się zmienia i może to przesunąć, która transza wygaśnie pierwsza (pośrednio także lekcje z innego zakupu). Nie zmieniaj tego bez decyzji właściciela („Do ustalenia” 15).
- Okno **wstrzymane** na czas oczekiwania na nowy termin po odwołaniu przez lektora (A) i przedłużone o czas, o jaki Jagadam zawiodło (np. brak dostępnych terminów): technicznie przesunięcie `expires_at` transz zakupu o czas wstrzymania.
- **Przedłużenie okna na prośbę kursanta** (decyzja właściciela 3.12.2026, „model znany z siłowni”): przycisk w „Moje konto”. Przedłuża okno **całego zakupu** (wszystkich jego nieodbytych lekcji razem, czyli transz z jego `purchase_id`), nigdy pojedynczych lekcji. Limit: **jedno przedłużenie na 12 tygodni** (parametr `EXTENSION_COOLDOWN_WEEKS` = 12 w `wrangler.jsonc`), liczone od daty poprzedniego przedłużenia tego zakupu: jeśli kursant przedłuży okno dziś, kolejne przedłużenie jest możliwe najwcześniej za 12 tygodni (o ile okno jeszcze trwa). Długość przedłużenia: 2 tygodnie (decyzja właściciela 3.12.2026). Zapisz datę ostatniego przedłużenia na zakupie (nowa kolumna, migracja), wpis w historii salda i e-mail potwierdzający. Wstrzymanie okna z winy Jagadam (odwołanie przez lektora, brak dostępnych terminów) odbywa się automatycznie i nie liczy się do tego limitu.

### D. Poprawki z przeglądu kodu (błędy, nie nowe funkcje)
1. **Zwrot, który się nie udaje, wraca w cronie bez końca.** Dziś `bookingsCron` co 10 minut bierze rezerwacje `pending` po terminie akceptacji i woła `rejectBooking` → `fullRefund`. `fullRefund` (`lib/refunds.ts`) zwraca `"none"`, gdy zakup nie ma statusu `paid` (np. `needs_review`, czyli zakup opłacony dwa razy), albo `"stripe"`, gdy Stripe odrzuci zwrot. `rejectBooking` przekazuje ten wynik dalej, rezerwacja zostaje `pending`, a cron ponawia próbę co 10 minut bez końca i nikomu tego nie zgłasza. Do zrobienia:
   - wynik inny niż `done` logowany z kontekstem (id rezerwacji, id zakupu, status zakupu, wynik);
   - licznik prób (kolumna, migracja); po N nieudanych próbach rezerwacja wychodzi z pętli (stan widoczny w panelu) i idzie e-mail „zwrot nieudany” do `admin@` (`ADMIN_EMAIL`, sprawa techniczna);
   - `"none"` dla zakupu `needs_review` nie jest ponawiany w ogóle: od razu zgłoszenie, bo ponowienie nic nie zmieni;
   - po zmianie 6 ścieżka timeoutu znika, ale ta sama ochrona (log, licznik, e-mail, brak pętli) obowiązuje w `cancelByTutor` i w automatycznym odwołaniu przy konflikcie iCal (sekcja A), wszędzie tam, gdzie wołany jest `fullRefund`.
2. Zakup opłacony częściowo kodem polecającym: przy zwrocie z winy Jagadam kursant nie traci wartości kodu (wydaj nowy kod albo dolicz do zwrotu; „Do ustalenia” 6).
3. Po zmianie 6 usuń z `lib/bookings.ts` ścieżkę timeoutu, ale zostaw `fullRefund` dla odwołania przez lektora i dla zwrotów ręcznych.

### E. Regulamin i teksty (treść dostarcza właściciel; wypisz w `CLAUDE.md`, rozdz. 10)
- **sekcja regulaminu „Rezerwacja lekcji”:** przy zakupie kursant musi zarezerwować pierwszą lekcję i może od razu zarezerwować więcej (do wszystkich); pozostałe lekcje rezerwuje sam w „Moje konto”, wybierając spośród terminów dostępnych w kalendarzu lektora, w oknie ważności (12 tygodni); przy zakupie potwierdza, że o tym wie (sekcja I); lekcje nieumówione do końca okna przepadają (z zastrzeżeniem przedłużenia i wstrzymania okna, sekcja C);
- anulowanie ≥ 12 h → lekcja wraca do Portmonetki; < 12 h i nieobecność → lekcja przepada i liczy się jak odbyta (przy odstąpieniu też);
- spóźnienie: lekcja kończy się o planowanej godzinie, czas spóźnienia nie jest odrabiany, lektor czeka 10 minut, potem lekcja przepada jak przy nieobecności (sekcja H);
- okno 12 tygodni, przedłużenie okna zakupu o 2 tygodnie najwyżej raz na 12 tygodni;
- odstąpienie w 14 dni: zwrot automatyczny, na użytą metodę płatności, proporcjonalnie za nieodbyte lekcje;
- odwołanie przez lektora: kursant wybiera nowy termin albo zwrot;
- trzy tory zwrotów (sekcja F): odstąpienie, reklamacja/roszczenia ustawowe (odpowiedź w 14 dni), zwrot z dobrej woli na wniosek; procedura reklamacyjna opisana w regulaminie;
- **do prawnika:** przepadek lekcji < 12 h, skrócenie lekcji z powodu spóźnienia kursanta bez rekompensaty i zakończenie oczekiwania po 10 min jako nieobecność, wygasanie lekcji po 12 tygodniach (analogia: orzecznictwo o voucherach i kartach podarunkowych), brak jakiegokolwiek „wniosku zamiast zwrotu” przy odstąpieniu, treść przycisku „zamówienie z obowiązkiem zapłaty”, zgody przy zakupie.

### F. Trzy tory zwrotów zgodne z prawem PL (do wdrożenia i do opisania w regulaminie)

Stan prawny: ustawa o prawach konsumenta; publikacja tekstu jednolitego (rok, pozycja Dz.U.): **do potwierdzenia przez prawnika**. Numery artykułów poniżej to wskazówki dla prawnika, nie sprawdzone cytaty.

**Tor 1: odstąpienie od umowy (14 dni).** Automatyczny zwrot w Stripe na oryginalną metodę, w ciągu 14 dni od otrzymania oświadczenia (art. 32 ust. 1–2), proporcjonalnie za nieodbyte lekcje (art. 35, wzór z Etapu 7); podcasty po zgodach z art. 38 pkt 13 nie podlegają zwrotowi. Oświadczenie o odstąpieniu dopuszczalne w dowolnej formie (przycisk w „Moje konto” + e-mail do `kontakt@`); po przyjęciu odstąpienia e-mail z potwierdzeniem na trwałym nośniku z datą i godziną (art. 30 ust. 3–4). Bez „wniosku”, bez uznaniowości, bez opcji salda zamiast zwrotu.

**Tor 2: roszczenia ustawowe z winy Jagadam** (lektor odwołuje lub nie przychodzi, lekcja się nie odbywa, podcast niezgodny z opisem lub niedostępny). To nie jest dobra wola: kursantowi przysługują uprawnienia z przepisów o niewykonaniu lub nienależytym wykonaniu umowy oraz o niezgodności treści cyfrowej z umową (m.in. art. 43a nn. u.p.k.; art. 471 i 491 k.c.; do potwierdzenia przez prawnika). Kodeks wymaga więc:
- kursant wybiera nowy termin **albo** zwrot pieniędzy (zob. A i „Do ustalenia” 5); nie wolno narzucić samego salda;
- reklamacja ze strony kursanta: **odpowiedź w 14 dni** od otrzymania, na papierze lub innym trwałym nośniku (e-mail); brak odpowiedzi w terminie = uznanie reklamacji (art. 7a u.p.k.; do potwierdzenia przez prawnika);
- termin 28 dni z toru 3 **nie** ogranicza tego toru; nie zapisuj w regulaminie krótszych terminów zgłoszenia niż ustawowe (ryzyko klauzuli niedozwolonej);
- w panelu: formularz/akcja „reklamacja kursanta” z licznikiem 14 dni i alertem, gdy zostaje 3 dni (e-mail do `kontakt@`, `CONTACT_EMAIL`). Do tej samej akcji trafiają zgłoszenia „lekcja się nie odbyła” z sekcji G.

**Tor 3: zwrot z dobrej woli** (np. kursant rezygnuje po 14 dniach, lekcje nie zostały wykorzystane). Wniosek kursanta w „Moje konto” (formularz, e-mail do `kontakt@`), uznaniowo rozpatrywany przez właściciela; w regulaminie jasno: „poza odstąpieniem i reklamacją zwrot nie przysługuje, ale możesz poprosić”. Termin na złożenie wniosku: 28 dni od płatności (do potwierdzenia, „Do ustalenia” 1), odpowiedź w 14 dni (dla porządku). Zwrot wykonany jako „Zwrot z mojej winy” w panelu (kwota od admina). Nie nazywaj tego „zwrotem z winy”, jeśli to dobra wola.

**Czego unikać (ryzyko; do przeglądu prawnika):** wyłączenia odpowiedzialności za niewykonanie lekcji, skracania ustawowych terminów, zastępowania zwrotu saldem bez wyraźnego wyboru kursanta, jednostronnego przepadku opłaconych lekcji bez drogi odzyskania (dlatego wyjątek na uznanie i przedłużenie okna).

### G. Przepadek lekcji, nieobecność i e-maile

- Przepadek (`forfeited`) następuje: (a) przy anulowaniu przez kursanta później niż 12 h przed lekcją, natychmiast; (b) przez automatyczne rozliczenie (poniżej). System nie widzi, czy kursant był na lekcji, więc „nieobecność” i „odbyta” różnią się tylko opisem w e-mailu; dla salda, pieniędzy i wzoru odstąpienia skutek jest ten sam (lekcja zużyta: `lessons_used` +1, Portmonetka bez zmian).
- **Automatyczne rozliczenie** (nowy krok crona, co 10 min): lekcja `scheduled`, której planowany koniec minął o co najmniej `SETTLE_AFTER_MIN` (domyślnie 15, w `wrangler.jsonc`), przechodzi w status rozliczona (`done`) i zużywa lekcję (`lessons_used` +1), chyba że admin wcześniej oznaczył ją jako „lektor nieobecny” albo odwołał (`cancelByTutor`). Wzorowane na automatycznym potwierdzaniu lekcji u Preply. Nie ma ręcznego odhaczania jako warunku rozliczenia; `markNoShow` zostaje jako akcja wyjątkowa (kursant był nieobecny, ale lektor chce to odnotować przed rozliczeniem), a „Odbyta” jako opcja ręczna.
- **Zgłoszenie problemu przez kursanta:** e-mail po rozliczeniu (`booking.settled`) zawiera przycisk „Zgłoś, że lekcja się nie odbyła” ważny 72 h od rozliczenia; ten sam przycisk jest przy lekcji w „Moje konto”. Po 72 h przycisk jest nieaktywny, a link z e-maila pokazuje komunikat o upływie terminu (kursant nadal może złożyć zwykłą reklamację, tor 2). Zgłoszenie trafia do **tej samej akcji „reklamacja kursanta” w panelu**, którą wprowadza sekcja F (tor 2): licznik 14 dni na odpowiedź, alert 3 dni przed terminem, e-mail do `kontakt@` (`CONTACT_EMAIL`). Admin może „przywrócić lekcję” do Portmonetki (wyjątek na uznanie) albo odrzucić zgłoszenie z uzasadnieniem.
- E-mail `booking.forfeited` do kursanta: **przy późnym anulowaniu wysyłany od razu** (dziś: dopiero 10 minut po terminie lekcji, co nie ma sensu); **przy automatycznym rozliczeniu e-mail `booking.settled`** wysyłany w momencie rozliczenia (zastępuje dotychczasowy e-mail 10 minut po początku). E-mail ma być potwierdzeniem na trwałym nośniku: termin, informacja, że lekcja została rozliczona i zużyta, zasada 12 h, przycisk zgłoszenia problemu (72 h).
- Wyjątek na uznanie: akcja admina „przywróć lekcję” w karcie kursanta (lekcja wraca do Portmonetki, wpis w historii salda, e-mail do kursanta).
- Wzór zwrotu proporcjonalnego przy odstąpieniu zostaje: lekcja przepadła liczy się jak odbyta (do oceny prawnika).
- Przed płatnością (strona zakupu, obok przycisku): jedno krótkie podsumowanie zasad: 12 h, przepadek, spóźnienie (10 min), okno 12 tygodni, przedłużenie, odstąpienie 14 dni. Teksty w Sanity.

### H. Spóźnienie kursanta (decyzja właściciela 3.12.2026)

Zasada mechaniczna, bez decyzji lektora w trakcie lekcji i bez negocjacji przez SMS:
1. **Lekcja kończy się o planowanej godzinie.** Czas spóźnienia nie jest odrabiany ani przedłużany; lekcja skrócona liczy się jak odbyta (zużyta, bez zmian w rozliczeniu z sekcji G).
2. **Lektor czeka `LATE_GRACE_MIN` = 10 minut** (nowy parametr w `wrangler.jsonc`, tylko do tekstów i podpowiedzi w panelu; nie zmienia crona rozliczenia). Kursant, który dołączy w tym czasie, ma lekcję (skróconą). Po 10 minutach lektor może zakończyć oczekiwanie: używa istniejącego `markNoShow` (akcja wyjątkowa z sekcji G), lekcja przepada jak przy nieobecności. Nie ma osobnego statusu „spóźniony”.
3. **Wyjątki wyłącznie przez „przywróć lekcję”** (sekcja G), nie przez ustną lub SMS-ową zgodę: zostaje wpis w historii salda i e-mail do kursanta. Nie twórz skrótu ani osobnej akcji „wydłuż lekcję”.
4. **Teksty w Sanity** (bez nowego crona i bez nowych e-maili):
   - jedno zdanie w podsumowaniu zasad przy płatności (sekcja G);
   - punkt w regulaminie (sekcja E);
   - zdanie w e-mailu potwierdzającym rezerwację (`purchase.confirmation` / potwierdzenie terminu): „Spóźnisz się? Lekcja kończy się o planowanej godzinie, lektor czeka 10 minut od jej początku.” E-maila z przypomnieniem o lekcji w systemie nie ma (wydarzenie w kalendarzu Google ma tylko domyślne przypomnienie Google); w tym etapie go nie tworzymy;
   - w „Moje konto” przy najbliższej lekcji ta sama informacja jednym zdaniem.
5. **Szablon odpowiedzi właściciela** (wpisz do `docs/INSTRUKCJA.md`, to nie jest tekst w systemie): „Zasady są w regulaminie: lekcja kończy się o {godzina}. Jeśli dołączysz w ciągu 10 minut od początku, zrobimy resztę czasu. Później lekcja przepada.”

Kod: bez nowych tabel i migracji. Do zrobienia: parametr `LATE_GRACE_MIN`, klucze tekstów w `copyFields.ts`, treść w Studio, wpis w panelu `/admin` przy lekcji dziś (podpowiedź „po {godz. startu + 10 min} możesz zakończyć oczekiwanie”, jeśli to proste; jeśli nie, pomiń).

### I. Rezerwacja przy zakupie: wymagana tylko pierwsza lekcja, dobrowolnie od 1 do N (decyzja właściciela 3.12.2026)

1. **Zakup produktu z lekcjami** (`podcast_lesson`, `lesson_addon`, `lesson_package`, `lesson_package8`): kursant musi wybrać **co najmniej jeden termin** (pierwszą lekcję) i może dobrowolnie wybrać więcej, **od 1 do N** (N = liczba lekcji produktu; przy produktach z jedną lekcją to zawsze dokładnie jeden). Dalej bez zmian dla każdego wybranego terminu: trzymanie slotu 30 min, iCal, unikalność slotu, automatyczna akceptacja po płatności (decyzja 6), sprawdzenie iCal w webhooku (sekcja A).
2. **Pozostałe lekcje** (N minus liczba wybranych terminów; np. pakiet 4 z jednym terminem: 3) webhook nadaje bez terminu: transza `lesson_grants` ma pełną liczbę lekcji zakupu i okno 12 tygodni, a lekcje są w Portmonetce. Kursant rezerwuje je sam w „Moje konto” (`/konto/termin`, rezerwacja z puli z wyborem podcastu z konta), te same reguły kalendarza. Nieumówione po oknie przepadają (cron wygaszania), z zastrzeżeniem przedłużenia i wstrzymania okna (sekcja C). Brak wolnych terminów w kalendarzu lektora to wina Jagadam: okno jest wstrzymywane lub przedłużane (sekcja C).
3. **Podcasty wybranych terminów:** pakiet ma przy każdym wybranym terminie select podcastu spośród wybranych w kroku 1; każdy podcast najwyżej raz (dziś `pairSlots` wymaga każdego podcastu dokładnie raz, bo terminów jest tyle co podcastów; teraz terminów może być mniej, a podcasty bez terminu są nadane normalnie). Produkty z jednym podcastem przypisują go same, jak dziś.
4. **Jedyny nowy wymóg: potwierdzenie.** Przy produkcie z więcej niż jedną lekcją (pakiet 4 i 8) na podsumowaniu przed płatnością jest osobny, **niezaznaczony** checkbox z treścią z Sanity (nowy klucz, np. `purchase.consent.booking`). Proponowana treść do zatwierdzenia przez właściciela: „Wiem, że kolejne lekcje zarezerwuję sam w „Moje konto”, wybierając spośród terminów dostępnych w kalendarzu lektora, w ciągu 12 tygodni od zakupu.” Bez zaznaczenia serwer odrzuca przejście do płatności (jak dziś przy `purchase.consent.*`, komunikat z Sanity). Zapis: treść i data potwierdzenia w e-mailu `purchase.confirmation` (trwały nośnik) oraz rodzaj zgody na zakupie (rozszerzenie `purchases.consent_kind` albo osobne pole; wybierz prostsze i opisz). Checkbox jest przy **każdym** pakiecie, także gdy kursant od razu wybierze wszystkie terminy (decyzja właściciela 3.12.2026), bo lekcja anulowana ≥ 12 h przed wraca do Portmonetki i nowy termin kursant wybiera sam. Przy produktach z jedną lekcją checkboxa nie ma.
5. **Kod:**
   - `chooseSlots` w `lib/purchaseFlow.ts`: przyjmuje od 1 do `PRODUCTS[product].lessons` terminów (zamiast dokładnie tylu), w oknie `windowEnd` (12 tygodni); reguły kalendarza (przerwy, limit dzienny) bez zmian;
   - strona `/zakup/[product]`: krok terminów wymaga co najmniej jednego terminu i pozwala dobrać kolejne do N (przycisk „Dalej” aktywny od 1; tekst `slots.selected` „Wybrano {n} z {need}” do przejrzenia, np. „Wybrano {n} (najwyżej {need})”); podsumowanie z checkboxem z pkt 4 i informacją, ile lekcji czeka w Portmonetce;
   - `pairSlots` i webhook (`fulfillCheckout` w `lib/purchases.ts`): tyle rezerwacji, ile wybranych terminów, pełna liczba lekcji w saldzie i transzy; trzymanie slotów i sprawdzenie iCal w webhooku (sekcja A) dla wszystkich wybranych terminów; konflikt jednego terminu odwołuje tylko ten termin (`cancelByTutor`), reszta zostaje;
   - odstąpienie (`/konto/odstapienie/...`) już obsługuje lekcje bez terminu, sprawdzić tylko testem;
   - `CLAUDE.md` (Etap 8, Flow 2) i `docs/INSTRUKCJA.md` opisują nową zasadę.

## 2. Do ustalenia z właścicielem przed kodem

### Odpowiedzi właściciela (3.12.2026) — obowiązują przy kodzie

1. Tor 3: wniosek do **28 dni od płatności**, odpowiedź do **14 dni**.
2. Zmiana terminu: **bez limitu**, do 12 h przed lekcją.
3. „Przywróć lekcję” w karcie kursanta: **tak**.
4. Przedłużenie okna: o **2 tygodnie** (raz na 12 tygodni, sekcja C).
5. Odwołanie przez lektora, kursant wybiera zwrot: **zawsze wartość jednej odwołanej lekcji** (wzór z Etapu 7: zapłacone × wartość lekcji ÷ wartość katalogowa zakupu; „Lekcja do podcastu”: cała zapłacona kwota). Podcasty i reszta zakupu zostają (kursant przy zakupie zgodził się na dostarczenie podcastu). **Do prawnika:** czy przy „Podcast + lekcja” (lekcja próbna) kursant może żądać zwrotu całości, gdy lekcja się nie odbędzie (art. 491 § 2 k.c.).
6. Kod za polecenie przy zwrocie z winy Jagadam: **nowy kod** na część zwrotu przypadającą na kod (proporcjonalnie), ważny 3 miesiące; pieniądze wracają najwyżej do kwoty faktycznie zapłaconej.
7. Nazwa w UI: **„Saldo lekcji”** (w prompcie „Portmonetka” = saldo lekcji w UI).
8. Rozliczenie **15 min** po planowanym końcu, zgłoszenie problemu **72 h**, bez przypomnienia do lektora.
9. Konflikt kalendarza przy płatności: **tak**, jak w sekcji A.
10. Rezerwacja przy zakupie: od 1 do N terminów, checkbox przy każdym pakiecie (sekcja I).
11. Prezent admina: **12 tygodni**; oferta indywidualna bez zmian; przedłużanie tylko dla zakupów.
12. Dane na produkcji: transze zakupów dostają koniec okna = data zakupu + 12 tygodni (nigdy wcześniej niż obecny); ewentualne `pending` → `scheduled`, otwarte prośby o zmianę → akceptacja; wykonanie przy wdrożeniu, za potwierdzeniem właściciela.
13. iCal w webhooku: **Workers Paid** (właściciel zmienia plan w Cloudflare); logika z sekcji A bez zmian.
14. Teksty UI i e-maili pisze Claude (copy-00xx.json → Sanity), właściciel poprawia w Studio; regulamin i zgody prawne pisze właściciel.
15. Przydział transz: **zostaje łączny** (`allocateGrants` bez zmian).

1. **Tor 3 (dobra wola):** 28 dni od płatności jako termin na złożenie wniosku (jak u Preply) i do 14 dni na Twoją odpowiedź? (tor 3 nie ogranicza torów 1 i 2).
2. **Zmiana terminu:** zostawiamy limit „jedna zmiana na lekcję”, czy bez limitu do 12 h przed lekcją? Za „bez limitu”: jedna reguła (12 h) dla zmiany i anulowania, prostszy kod i teksty; anulowanie ≥ 12 h i tak pozwala wybrać nowy termin bez limitu, więc limit zmian łatwo obejść.
3. **Wyjątek na Twoje uznanie** (choroba, siła wyższa) przy lekcji przepadłej < 12 h: przycisk „przywróć lekcję” w karcie kursanta? Za: daje drogę odzyskania lekcji, co zmniejsza ryzyko uznania przepadku za klauzulę niedozwoloną.
4. **Długość przedłużenia okna** (sam mechanizm i limit „raz na 12 tygodni” są już zdecydowane, sekcja C): 4 tygodnie czy inaczej?
5. **Odwołanie przez lektora, wybór zwrotu:** pełny zwrot całego zakupu (z podcastami) gdy żadna lekcja z zakupu się nie odbyła, a gdy część się odbyła, zwrot wartości jednej lekcji (80 zł wg wzoru z Etapu 7)? Czy zawsze pełny zwrot zakupu?
6. **Kod polecający przy zwrocie** (D.2): wydać nowy kod 100 zł czy doliczyć do zwrotu?
7. **Nazwa w UI:** „Portmonetka”, „Moje lekcje” czy „Saldo lekcji”.
8. **Parametry automatycznego rozliczenia** (samo rozliczenie jest już zdecydowane, sekcja G): moment (propozycja 15 minut po planowanym końcu) i okno zgłoszenia problemu przez kursanta (propozycja 72 h). Czy chcesz też krótkie przypomnienie e-mailem do siebie 5 minut przed rozliczeniem, żebyś mógł oznaczyć własną nieobecność?
9. **Kolizja kalendarza przy płatności:** potwierdzamy rozwiązanie z sekcji A (ponowne pobranie iCal bez cache w chwili potwierdzenia płatności; konflikt = ścieżka „lektor odwołuje”)? Sposób wykonania: pytanie 13.

### Pytania po przeglądzie kodu (3.12.2026)

10. **Rezerwacja przy zakupie: rozstrzygnięte 3.12.2026** (decyzja 9, sekcja I): wymagana co najmniej pierwsza lekcja, dobrowolnie od 1 do N terminów, reszta w Portmonetce, potwierdzenie checkboxem przy pakietach. Uwaga do pytania 13: przy wielu terminach webhook sprawdza iCal dla każdego z nich (jedno pobranie pliku, więcej porównań).
11. **Prezent admina i oferta indywidualna.** Dziś prezent ma okno `GIFT_WINDOW_WEEKS = 4` (`lib/validity.ts`), oferta `offers.validity_months` (ustawia admin, 1–24 mies.). Czy też dostają 12 tygodni i czy można je przedłużać?
    - (a) Bez zmian: prezent 4 tygodnie, oferta jak w ofercie, bez przedłużania.
    - (b) Prezent 12 tygodni (zmiana stałej i tekstów), oferta bez zmian.
    - (c) Przedłużanie także dla prezentu i oferty. Kod: przedłużenie jest zdefiniowane per zakup (`purchase_id`, data ostatniego przedłużenia na zakupie); prezent admina nie ma zakupu, więc datę przedłużenia trzeba by trzymać na transzy `lesson_grants`.
12. **Dane na produkcji przed wdrożeniem.** Stan D1 z 3.12.2026: brak rezerwacji `pending` i `held`, brak otwartych próśb o zmianę terminu; jedna rezerwacja `scheduled` (id 15, Julia, 7.12.2026 10:30, zakup 16). Proponowany plan (wykonanie dopiero po Twojej decyzji):
    - tuż przed wdrożeniem powtórzyć odczyt (`status IN ('pending','held')` albo `reschedule_to IS NOT NULL`), bo stan może się zmienić;
    - każda `pending` → `scheduled` (`approval_deadline = NULL`) i e-mail z potwierdzeniem terminu; albo, do wyboru, odrzucenie z pełnym zwrotem jak dziś;
    - otwarte prośby o zmianę terminu: zaakceptować albo zostawić stary termin (do wyboru) przed usunięciem `decideReschedule` i kolumn `reschedule_*` z kodu;
    - transze istniejących zakupów (w tym zakupu 16): zostawić obecne `expires_at` (4/8 tygodni) albo przesunąć do 12 tygodni od zakupu (do wyboru);
    - rezerwacja Julii na 7.12 nie wymaga zmiany statusu; jeśli lekcja odbędzie się przed wdrożeniem, rozliczasz ją jak dziś („Odbyta”);
    - kopia: D1 Time Travel (7 dni) przed migracją.
13. **Sprawdzenie iCal w webhooku Stripe a limit CPU.** Wymaganie z sekcji A zostaje (świeży iCal bez cache przy potwierdzeniu płatności chroni przed podwójną rezerwacją). Ryzyko: plan darmowy Workers ma limit 10 ms CPU i już dziś zdarzają się błędy 1102; parsowanie `ical.js` w webhooku może go przekroczyć, a webhook, który pada, Stripe ponawia. Opcje:
    - (a) **Workers Paid** (5 USD/mies., limit CPU do 30 s na żądanie): najprostsze, bez zmian w logice; usuwa też dzisiejsze błędy 1102. Ryzyko: brak (koszt stały).
    - (b) **Sprawdzenie w `waitUntil` lub w cronie** (webhook najpierw potwierdza rezerwację, sprawdzenie iCal potem; przy konflikcie `cancelByTutor` i wybór nowy termin / zwrot): 0 zł. Ryzyko: na darmowym planie `waitUntil` i cron mają ten sam limit 10 ms CPU, więc parsowanie może nadal padać; kursant dostaje najpierw potwierdzenie, a potem odwołanie (gorsze doświadczenie, więcej zwrotów i e-maili).
    - (c) **Google Calendar API `freeBusy`** zamiast parsowania iCal, przez istniejące konto serwisowe (`lib/gcal.ts`): 0 zł, mało CPU (krótki JSON zamiast pliku ICS). Ryzyko i koszt: trzeba udostępnić prywatny kalendarz kontu serwisowemu (uprawnienie „widzi tylko wolny/zajęty”); odejście od decyzji z Etapu 8, by zajętość czytać tylko z prywatnego iCal; zależność od limitów zapytań Google; zmiana w `lib/calendar.ts` (`googleBusy`, `calendarStatus`).
14. **Teksty prawne i produktowe z oknem i zasadą 24 h.** Treść dostarczasz Ty; system ich nie zmienia. Miejsca (stan Sanity z 3.12.2026):
    - okno w tygodniach: `purchase.window` w „Strona zakupu” („…w ciągu {weeks} tygodni od zakupu…”; liczba z kodu, `windowWeeks`); oferta w miesiącach: `offer.item.validity`, `admin.offer.validity`. Opisy produktów (`product-*`), zgody `purchase.consent.podcast` / `purchase.consent.lessons` i regulamin (`legalDoc-terms`, dziś wersja robocza) nie podają liczby tygodni; zapis o oknie trzeba dopisać do regulaminu (sekcja E);
    - rezerwacja przy zakupie od 1 do N lekcji (sekcja I): nowa treść checkboxa `purchase.consent.booking` (propozycja w sekcji I, pkt 4), sekcja regulaminu „Rezerwacja lekcji”; do przejrzenia `slots.selected` („Wybrano {n} z {need} terminów…”), `purchase.email.bookings` (lista terminów w e-mailu, teraz wybrane terminy plus informacja o lekcjach w Portmonetce) i opisy pakietów w `product-lesson_package` / `product-lesson_package8`, jeśli sugerują wybór wszystkich terminów przy zakupie;
    - zasada 24 h i akceptacja lektora (do zmiany po decyzjach 1 i 6): w „Moje konto” `account.booking.confirmCancelLate`, `account.booking.errReschedule`, `account.booking.forfeited`, `account.booking.sent`, `account.lessons.hint`; w „Umów lekcję” `account.booking.approvalNote`; w panelu `admin.ledgerKind.forfeited`, `admin.calendar.timeoutTitle`; we wspólnych `calendar.eventDescription`, `purchase.email.bookings`; na stronie zakupu `purchase.approvalNote`; szablony e-maili `admin.bookingCancelled`, `admin.bookingForfeited`, `admin.bookingRequest`, `admin.bookingTimeout`, `admin.bookingTimeoutPool`, `booking.accepted`, `booking.forfeited`, `booking.timeout`;
    - `docs/INSTRUKCJA.md`: okno 4/8 tygodni i 24 h w scenariuszach (m.in. linie 133–147, 192, 213, 263–269, 318, 350–366).
15. **Okno per zakup a wspólny przydział transz** (z sekcji C). `allocateGrants` liczy lekcje łącznie ze wszystkich transz kursanta, od najwcześniej wygasającej. Rezerwacja ma `purchase_id` tylko wtedy, gdy powstała przy zakupie; rezerwacja z Portmonetki go nie ma.
    - (a) Zostaje przydział łączny. Kod: tylko `UPDATE expires_at` transz zakupu. Skutek: przedłużenie zakupu A może pośrednio chronić lekcje z zakupu B (zmienia się kolejność transz), więc reguła „przedłużenie dotyczy całego zakupu, nigdy innych lekcji” jest spełniona dla dat, ale nie zawsze dla tego, która lekcja przepadnie.
    - (b) Przydział per zakup. Kod: rezerwacja z Portmonetki musi dostać transzę (np. najwcześniej wygasającą w chwili rezerwacji), a `allocateGrants`, `shrinkGrants`, cron wygaszania i `scripts/check-lessons.sql` liczą per transza. Większa zmiana i migracja istniejących rezerwacji.

## 3. Testy do dopisania w `docs/INSTRUKCJA.md`

Saldo w testach według definicji z decyzji 2: **Portmonetka** = lekcje niezarezerwowane i niezużyte (`free`); **zużyte** = `lesson_balance.lessons_used`.

- zakup pakietu 4: krok terminów bez żadnego terminu nie przechodzi dalej; z jednym terminem (pierwsza lekcja) z podcastem przechodzi; bez zaznaczenia checkboxa „kolejne terminy wybiorę sam spośród dostępnych” przejście do płatności jest zablokowane (także przy ręcznie wysłanym formularzu); po płatności pierwsza lekcja od razu `scheduled`, e-mail z treścią potwierdzenia i datą, brak etapu akceptacji, kalendarz Google z wydarzeniem blokuje slot; Portmonetka 3, zużyte bez zmian; kursant rezerwuje kolejną lekcję w „Moje konto” z wyborem podcastu → Portmonetka 2; pakiet 8 analogicznie (Portmonetka 7); pakiet 4 z dwoma terminami: dwie rezerwacje `scheduled`, każdy podcast najwyżej raz, Portmonetka 2; pakiet 4 z czterema terminami: Portmonetka 0, checkbox nadal wymagany; próba piątego terminu (ręcznie sklejony adres) odrzucona; przy dwóch terminach, z których jeden zajmie wydarzenie Google przed webhookiem: odwołany tylko ten termin, kursant dostaje wybór (nowy termin / zwrot), drugi zostaje `scheduled`; „Podcast + lekcja” i „Lekcja do podcastu”: jeden termin, bez checkboxa;
- lekcje z pakietu nieumówione do końca okna 12 tygodni przepadają (cron wygaszania, wpis „expired”), umówione przed końcem okna zostają;
- automatyczne rozliczenie: lekcja bez żadnej akcji admina po 15 min od końca staje się rozliczona, zużyte +1, Portmonetka bez zmian, e-mail `booking.settled`; lekcja oznaczona wcześniej „lektor nieobecny” nie zostaje rozliczona i kursant dostaje wybór (nowy termin / zwrot);
- zgłoszenie problemu: w 72 h od rozliczenia przycisk w e-mailu i w „Moje konto” działa, zgłoszenie pojawia się w panelu jako reklamacja z licznikiem 14 dni, e-mail na `kontakt@`; „przywróć lekcję” → Portmonetka +1, wpis w historii, e-mail do kursanta; **po 72 h** przycisk w „Moje konto” jest nieaktywny, a link z e-maila pokazuje komunikat o upływie terminu (bez zgłoszenia w panelu);
- spóźnienie kursanta: kursant dołącza 8 min po początku, lekcja kończy się o planowanej godzinie, po rozliczeniu zużyte +1, Portmonetka bez zmian; kursant nie dołącza w ciągu 10 min, lektor oznacza nieobecność, lekcja przepada, zużyte +1, Portmonetka bez zmian, e-mail; „przywróć lekcję” po takim przypadku: Portmonetka +1 i wpis w historii; zasada 10 min widoczna w podsumowaniu przy płatności, w e-mailu potwierdzającym i w „Moje konto”;
- przedłużenie okna: kursant przedłuża okno zakupu o 2 tygodnie, `expires_at` wszystkich transz tego zakupu przesuwa się o 2 tygodnie (transze innych zakupów bez zmian), wpis w historii salda, e-mail; druga próba przed upływem 12 tygodni od przedłużenia jest odrzucona (przycisk nieaktywny z datą, od kiedy znów możliwe); po 12 tygodniach, jeśli okno jeszcze trwa, kolejne przedłużenie działa; wstrzymanie okna po odwołaniu przez lektora nie blokuje przedłużenia;
- anulowanie 13 h przed: Portmonetka +1, zużyte bez zmian; 11 h przed: lekcja przepada, zużyte +1, Portmonetka bez zmian, e-mail od razu;
- zmiana terminu bez zgody lektora, ≥ 12 h przed: Portmonetka i zużyte bez zmian;
- odstąpienie kursanta: automatyczny zwrot w Stripe na użytą metodę płatności, kwota proporcjonalna, wzór w e-mailu, brak opcji salda zamiast zwrotu;
- lektor odwołuje lekcję z karty kursanta: e-mail, kursant wybiera nowy termin albo zwrot, zwrot dochodzi, saldo zgodne (`scripts/check-lessons.sql`);
- zwrot z dobrej woli (tor 3): kursant po 14 dniach wysyła wniosek z „Moje konto” → e-mail na `kontakt@`, wniosek w panelu z licznikiem; admin akceptuje → „Zwrot z mojej winy” z kwotą wpisaną przez admina (limit na serwerze), lekcje zabrane albo zostawione według wyboru, saldo zgodne (`scripts/check-lessons.sql`); admin odrzuca → e-mail z uzasadnieniem, nic się nie zmienia; wniosek po 28 dniach od płatności niemożliwy (jeśli właściciel potwierdzi termin);
- błąd przy zwrocie (D.1): zakup `needs_review` albo odrzucenie przez Stripe → log z kontekstem, brak pętli co 10 min, po N próbach (dla `needs_review` od razu) e-mail do `admin@`, stan widoczny w panelu;
- porzucona płatność zwalnia sloty po 30 min; dwie równoległe rezerwacje tego samego slotu: przechodzi jedna.

## 4. Na koniec
`CLAUDE.md` i `docs/INSTRUKCJA.md` opisują stan końcowy; raport: co zrobione, jak przetestować, co czeka na decyzję. Commit po zielonych testach; push dopiero na prośbę.
