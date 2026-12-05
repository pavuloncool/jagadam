# audit-overlay

Nakładka, która pokazuje punkty audytu UI na żywych ekranach. Przy każdym punkcie zbiera decyzję (TAK / NIE, wariant, uwaga) i eksportuje wszystkie decyzje do pliku. Narzędzie dla właściciela, nie część produktu. Kursant nigdy go nie widzi. Etykiety są w kodzie (wyjątek od zasady nr 2 w `CLAUDE.md`).

- `overlay.js` — jeden plik, bez zależności, działa na dowolnej stronie.
- `demo/` — przykład z adapterami `text` i `selector`: `demo/index.html` + `demo/audit.json` (konfiguracja „audit-demo” w `.claude/launch.json`, port 4317).
- Audyt Jagadam: `docs/audyt-ui.json` (z `docs/AUDYT-UI.md`).

## Jak używać w Jagadam

1. Zaloguj się jako admin i otwórz `/api/audit/mode?on=1`. Serwer ustawia podpisane ciasteczko `jagadam_audit`: HttpOnly, ważne 8 h, ważne dla tej przeglądarki. Bez sesji admina adres zwraca 404.
2. Wyloguj się i zaloguj na konto testowe (np. Julia). Ciasteczko zostaje, więc widzisz ekran oczami kursanta.
3. Panel po prawej:
   - **Przed / Po**: „Po” ukrywa elementy do usunięcia i zwija elementy do zwinięcia; „Przed” przywraca stronę bez przeładowania.
   - Lista punktów w trzech grupach: **Ten ekran**, **Poza ekranem** (adres pasuje, ale elementu nie ma, np. brakuje stanu testowego) i **Inne ekrany**.
4. **Wyłącz tryb audytu** w panelu (albo `/api/audit/mode?off=1`) usuwa ciasteczko.

Decyzje są w `localStorage` tej przeglądarki. Przetrwają przeładowanie i przejścia między stronami. **Eksport JSON** albo **Eksport MD** zapisuje komplet decyzji (wszystkie punkty, także bez decyzji) do pliku, który przekazujesz dalej.

Jak to działa w aplikacji:
- `lib/auditMode.ts`: ciasteczko (HMAC kluczem wyprowadzonym z `BETTER_AUTH_SECRET`).
- `getT` (`lib/sanity.ts`): w trybie audytu dokleja do każdego tekstu niewidoczny znacznik z kluczem. Dzieje się to tylko przy renderowaniu strony, nigdy w server action, trasie API, e-mailu ani Stripe.
  Stronę rozpoznaje po `Accept`: `text/html` (pełne ładowanie) albo `text/x-component` (nawigacja w aplikacji). Odpowiedź na akcję (np. „Zapisz”) nie ma znaczników, więc zaraz po niej punkty mogą pokazać „nie znaleziono”. Wystarczy przejść dalej albo przeładować stronę.
- `app/layout.tsx`: dodaje skrypt nakładki.
- `/api/audit/overlay` i `/api/audit/audit`: bez ważnego ciasteczka zwracają 404.
- Bez trybu audytu strona jest identyczna jak wcześniej: brak skryptu, brak znaczników.

## Na innej stronie

Skrypt:

```html
<script src="overlay.js" data-audit-src="audit.json"></script>
```

Bookmarklet (plik `audit.json` wczytujesz potem przyciskiem **Wczytaj audit.json**):

```text
javascript:(()=>{const s=document.createElement('script');s.src='http://localhost:4317/overlay.js';document.documentElement.appendChild(s)})()
```

Strona z restrykcyjnym CSP zablokuje bookmarklet. Wtedy wklej treść `overlay.js` do konsoli.

Konfiguracja przed załadowaniem skryptu:

```js
window.AUDIT_OVERLAY_CONFIG = {
  auditSrc: "audit.json",
  offUrl: "/wyloguj-audyt",
  labels: { title: "UI audit" },
  adapters: {},
};
```

Po załadowaniu nakładka jest dostępna jako `window.AuditOverlay` (`load(audit)`, `show()`, `refresh()`, `exportData()`, `adapters`).

## Format `audit-overlay/1`

```json
{
  "format": "audit-overlay/1",
  "id": "jagadam-ui-2026-12-04",
  "title": "Audyt UI Jagadam (4.12.2026)",
  "source": "docs/AUDYT-UI.md",
  "states": { "julia-pakiet": "Julia: pakiet + prezent, wolne lekcje" },
  "points": [
    {
      "id": "1.2",
      "group": "1",
      "action": "remove",
      "title": "Stałe dopiski z zasadami lekcji znikają z konta",
      "body": "Opis z audytu.",
      "kind": "business",
      "requiresState": "julia-pakiet",
      "sameAs": "1.1",
      "dependsOn": "1.1",
      "variants": [{ "id": "zwin", "title": "pod rozwijanym „Zasady lekcji”" }],
      "copyKeys": { "remove": ["account.lessonsHint"], "edit": [], "add": ["opis nowego tekstu"] },
      "targets": [
        {
          "route": "/konto",
          "query": { "lekcje": "historia" },
          "show": "hide",
          "variantShow": { "zwin": "collapse" },
          "anchors": [{ "type": "copyKey", "value": "account.lessonsHint", "closest": "p" }]
        }
      ]
    }
  ]
}
```

Pola punktu:
- `action`: `remove` | `merge` | `collapse` | `shorten` | `move` | `question`. Wyznacza kolor i etykietę.
- `kind: "business"`: punkt oznaczony jako decyzja biznesowa.
- `requiresState`: klucz z `states`. Panel pokazuje go, gdy elementu nie ma na ekranie.
- `sameAs` i `dependsOn`: informacja w panelu. Decyzji nie kopiujemy automatycznie.
- `variants`: dodatkowe warianty obok propozycji głównej. Wybrany wariant może zmienić `show` przez `variantShow`.
- `copyKeys`: teksty do usunięcia, zmiany i dodania. Lista dla wdrożenia, nakładka ich nie zmienia.

Pola celu (`targets`):
- `route`: ścieżka albo lista ścieżek. Obsługuje segmenty `:param` i `*`.
- `query`: wymagane parametry adresu. `"*"` oznacza dowolną wartość, `null` brak parametru.
- `show`: co robi tryb „po”.
  - `frame`: tylko ramka.
  - `hide`: ukrycie elementu.
  - `collapse`: zamiana na pasek „zwinięte”.
  - `strike`: tekst przekreślony.
- `anchors`: kotwice próbowane po kolei. Wygrywa pierwsza, która coś znajdzie.

Kotwice:

| `type` | `value` | Opcje |
|---|---|---|
| `selector` | selektor CSS | — |
| `text` | widoczny tekst (białe znaki ujednolicone, `{x}` = dowolny fragment) | `within`: kotwica zawężająca |
| `copyKey` | klucz tekstu z Sanity albo lista kluczy (tylko z dekoderem znaczników) | — |

Każda kotwica przyjmuje też opcje:
- `closest`: najbliższy przodek pasujący do selektora.
- `siblingsUntil`: element i jego następne rodzeństwo aż do selektora. Pusty selektor oznacza koniec rodzica.
- `nth`: wybór jednego trafienia.

Adapter `copyKey` czyta znaczniki stega (prefiks 4 × U+200B, bajty JSON-a w cyfrach o podstawie 4). Rozpoznaje dwa rodzaje znaczników: własne Jagadam (`{"key": …}`) i znaczniki Sanity Presentation (`href` z `path=`). Na stronach bez znaczników działają tylko `text` i `selector`. Własny adapter to funkcja `(anchor, ctx) => [{ el, range? }]` w `adapters`.

## Format eksportu `audit-overlay-decisions/1`

Zawiera `auditId`, `auditHash`, `source`, `exportedAt` i `decisions`. Każdy wpis w `decisions` ma klucz `id` punktu i pola: `title`, `action`, `decision` (`yes` | `no` | `null`), `variant`, `note`, `at`, `url`, `changedSinceDecision`. To ostatnie jest `true`, gdy treść punktu zmieniła się w `audit.json` po podjęciu decyzji. Eksport Markdown to lista: jeden wiersz na punkt z decyzją, wariantem i uwagą.
