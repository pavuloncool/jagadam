import { env } from "cloudflare:workers";
import { parseBusy, type Busy } from "@/lib/ical";
import { ACTIVE_SLOT_SQL, CANCEL_NOTICE_SEC, HOLD_GRACE_SEC, OPEN_LESSON_SQL } from "@/lib/lessonStatus";
import { recordEvent } from "@/lib/lessonEvents";
import { eligibleGrants } from "@/lib/lessonScope";
import { addDays, fromWarsaw, minToHm, toWarsaw } from "@/lib/tz";

/**
 * Kalendarz lekcji (Etap 8). Wolne terminy = grafik tygodniowy − wyjątki − zajętość z Google (iCal)
 * − rezerwacje (trzymane, czekające, umówione, prośby o zmianę) ± przerwa − limit lekcji dziennie,
 * od teraz + minimalne wyprzedzenie. Terminy powstają tylko z siatki godzin pracy (krok z ustawień).
 * Błąd pobrania iCal blokuje rezerwację (nie pokazujemy fałszywie wolnych terminów).
 */

export type Settings = {
  step_min: number;
  buffer_min: number;
  max_per_day: number;
  lead_hours: number;
  lesson_min: number;
  approval_hours: number;
};

export type Rule = { id: number; weekday: number; start_min: number; end_min: number };
export type Exception = { id: number; start_local: string; end_local: string; start_ts: number; end_ts: number; note: string | null };

export async function getSettings(): Promise<Settings> {
  const s = await env.DB.prepare("SELECT * FROM schedule_settings WHERE id = 1").first<Settings>();
  return s ?? { step_min: 30, buffer_min: 40, max_per_day: 6, lead_hours: 48, lesson_min: 50, approval_hours: 24 };
}

export async function getRules() {
  const { results } = await env.DB.prepare("SELECT * FROM schedule_rules ORDER BY weekday, start_min").all<Rule>();
  return results;
}

export async function getExceptions(fromTs = Math.floor(Date.now() / 1000) - 86400) {
  const { results } = await env.DB.prepare("SELECT * FROM schedule_exceptions WHERE end_ts > ? ORDER BY start_ts")
    .bind(fromTs)
    .all<Exception>();
  return results;
}

// --- Google Calendar (prywatne adresy iCal, tylko odczyt) ----------------------------------

export class CalendarUnavailable extends Error {}

const ICS_TTL_MS = 5 * 60_000;
const icsCache = new Map<string, { at: number; text: string }>();

/**
 * Adresy iCal z sekretów GOOGLE_CALENDAR_ICS_URL, _2, _3 (np. jagadam.online, pavulon.cool i kalendarz
 * z innego konta Google). Zajętość = suma wydarzeń ze wszystkich. Adresy są sekretami: nie trafiają do logów.
 */
function icsUrls(): string[] {
  const e = env as unknown as Record<string, string | undefined>;
  return ["GOOGLE_CALENDAR_ICS_URL", "GOOGLE_CALENDAR_ICS_URL_2", "GOOGLE_CALENDAR_ICS_URL_3"]
    .map((k) => e[k]?.trim())
    .filter((u): u is string => !!u);
}

/** Bez sekretu lokalnie: kalendarz bez wydarzeń (z ostrzeżeniem). Na produkcji brak sekretu = blokada. */
function noUrls(): never | null {
  if (env.BETTER_AUTH_URL?.startsWith("http://localhost")) {
    console.warn("[calendar] brak GOOGLE_CALENDAR_ICS_URL – lokalnie bez zajętości z Google");
    return null;
  }
  throw new CalendarUnavailable("Brak GOOGLE_CALENDAR_ICS_URL");
}

/** Treść jednego pliku iCal z pamięci (5 min) albo z sieci. `n` = numer kalendarza w komunikatach błędów. */
async function loadIcs(url: string, n: number, { fresh = false } = {}): Promise<{ at: number; text: string }> {
  const cached = icsCache.get(url);
  if (!fresh && cached && Date.now() - cached.at < ICS_TTL_MS) return cached;
  let res: Response;
  // Do diagnozy bez ujawniania sekretu: host i końcówka ścieżki (bez części tajnej).
  let shape = "zły adres";
  try {
    const u = new URL(url);
    shape = `${u.protocol}//${u.host}/…${u.pathname.slice(-11)}`;
  } catch {
    throw new CalendarUnavailable(`iCal ${n}: to nie jest adres URL (${url.length} znaków)`);
  }
  // cache: "no-store" omija pamięć danych vinext (podmieniony fetch), tak jak przy zapytaniach do Sanity.
  try {
    res = await fetch(url, { cache: "no-store" });
  } catch (e) {
    // Komunikat błędu bez sekretu: adres (także zakodowany) zamieniamy na skrót.
    const msg = String((e as Error)?.message ?? "").replaceAll(url, shape).replaceAll(encodeURI(url), shape).slice(0, 200);
    throw new CalendarUnavailable(`iCal ${n}: błąd sieci (${(e as Error)?.name ?? "?"}: ${msg}) · ${shape}`);
  }
  if (!res.ok) throw new CalendarUnavailable(`iCal ${n}: HTTP ${res.status} · ${shape}`);
  const text = await res.text();
  if (!text.includes("BEGIN:VCALENDAR")) {
    throw new CalendarUnavailable(`iCal ${n}: odpowiedź nie jest kalendarzem (${res.headers.get("content-type") ?? "?"}, ${text.length} B) · ${shape}`);
  }
  const entry = { at: Date.now(), text };
  icsCache.set(url, entry);
  return entry;
}

function parseOrThrow(ics: string, n: number, from: number, to: number): Busy[] {
  try {
    return parseBusy(ics, from, to);
  } catch (e) {
    console.error(`[calendar] iCal ${n}: błąd parsowania`, e);
    throw new CalendarUnavailable(`iCal ${n}: błąd parsowania`);
  }
}

const sortBusy = (b: Busy[]) => b.sort((x, y) => x.start - y.start || x.end - y.end);

/** Zajętość ze wszystkich kalendarzy Google w przedziale [from, to). Błąd któregokolwiek = CalendarUnavailable. */
export async function googleBusy(from: number, to: number, { fresh = false } = {}): Promise<Busy[]> {
  const urls = icsUrls();
  if (urls.length === 0) return noUrls() ?? [];
  const files = await Promise.all(urls.map((u, i) => loadIcs(u, i + 1, { fresh })));
  return sortBusy(files.flatMap((f, i) => parseOrThrow(f.text, i + 1, from, to)));
}

export type CalendarSource = { n: number; status: "ok" | "error"; reason?: string; fetchedAt?: number; events?: number };

/**
 * Stan kalendarzy Google dla panelu: ok / brak sekretu / błąd (gdy którykolwiek kalendarz ma błąd; przyczyna
 * techniczna bez adresu), stan każdego kalendarza osobno, a przy ok: najstarsze pobranie, liczba wydarzeń
 * i łączna zajętość na najbliższe 14 dni (same godziny, bez tytułów).
 * `fresh` pomija 5-minutową pamięć (przycisk „Pobierz teraz”).
 */
export async function calendarStatus({ fresh = false } = {}): Promise<{
  status: "ok" | "missing" | "error";
  reason?: string;
  fetchedAt?: number;
  events?: number;
  busy?: Busy[];
  sources: CalendarSource[];
}> {
  const urls = icsUrls();
  if (urls.length === 0) return { status: "missing", sources: [] };
  const now = Math.floor(Date.now() / 1000);
  const busy: Busy[] = [];
  const sources = await Promise.all(
    urls.map(async (url, i): Promise<CalendarSource> => {
      const n = i + 1;
      try {
        const f = await loadIcs(url, n, { fresh });
        busy.push(...parseOrThrow(f.text, n, now, now + 14 * 86400));
        return { n, status: "ok", fetchedAt: Math.floor(f.at / 1000), events: (f.text.match(/BEGIN:VEVENT/g) ?? []).length };
      } catch (e) {
        const reason = e instanceof CalendarUnavailable ? e.message : `iCal ${n}: nieznany błąd`;
        console.error("[calendar]", reason);
        return { n, status: "error", reason };
      }
    }),
  );
  const failed = sources.filter((s) => s.status === "error");
  if (failed.length > 0) return { status: "error", reason: failed.map((s) => s.reason).join("; "), sources };
  return {
    status: "ok",
    fetchedAt: Math.min(...sources.map((s) => s.fetchedAt ?? now)),
    events: sources.reduce((a, s) => a + (s.events ?? 0), 0),
    busy: sortBusy(busy),
    sources,
  };
}

// --- Wolne terminy -------------------------------------------------------------------------

type Booked = { start: number; day: string };

/** Terminy zajęte przez rezerwacje (także nowe terminy z czekających próśb o zmianę). */
async function bookedSlots(from: number, to: number, excludeIds: number[] = []): Promise<Booked[]> {
  const { results } = await env.DB.prepare(
    `SELECT r.id, r.start_ts, r.day, r.reschedule_ts, r.reschedule_day FROM lesson_requests r
     WHERE ${ACTIVE_SLOT_SQL} AND ((r.start_ts BETWEEN ?1 AND ?2) OR (r.reschedule_ts BETWEEN ?1 AND ?2))`,
  )
    .bind(from - 86400, to + 86400)
    .all<{ id: number; start_ts: number; day: string; reschedule_ts: number | null; reschedule_day: string | null }>();
  const out: Booked[] = [];
  for (const r of results) {
    if (excludeIds.includes(r.id)) continue;
    if (r.start_ts) out.push({ start: r.start_ts, day: r.day });
    if (r.reschedule_ts && r.reschedule_day) out.push({ start: r.reschedule_ts, day: r.reschedule_day });
  }
  return out;
}

/** `dayLeft`: ile lekcji można jeszcze zarezerwować w tym dniu (limit dzienny − istniejące rezerwacje). */
export type Slot = { start: number; local: string; date: string; time: string; dayLeft: number };

/**
 * Wolne terminy od teraz + wyprzedzenie do `until` (UTC, s). `excludeIds`: rezerwacje pomijane
 * (np. lekcja, której termin kursant zmienia, nie blokuje sama siebie). Rzuca CalendarUnavailable.
 */
export async function freeSlots(until: number, opts: { excludeIds?: number[]; now?: number } = {}): Promise<Slot[]> {
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  const [s, rules] = await Promise.all([getSettings(), getRules()]);
  const from = now + s.lead_hours * 3600;
  if (until <= from || rules.length === 0) return [];
  const L = s.lesson_min * 60;
  const B = s.buffer_min * 60;
  const [google, exceptions, booked] = await Promise.all([
    googleBusy(from - B, until + L + B),
    getExceptions(from),
    bookedSlots(from, until, opts.excludeIds),
  ]);
  // Wydarzenia z Google i rezerwacje: z przerwą; wyjątki (urlop): bez przerwy.
  const busy: Busy[] = [
    ...google.map((b) => ({ start: b.start - B, end: b.end + B })),
    ...booked.map((b) => ({ start: b.start - B, end: b.start + L + B })),
    ...exceptions.map((e) => ({ start: e.start_ts, end: e.end_ts })),
  ];
  const perDay = new Map<string, number>();
  for (const b of booked) perDay.set(b.day, (perDay.get(b.day) ?? 0) + 1);

  const slots: Slot[] = [];
  const firstDay = toWarsaw(from).date;
  const lastDay = toWarsaw(until).date;
  for (let day = firstDay; day <= lastDay; day = addDays(day, 1)) {
    const dayLeft = s.max_per_day - (perDay.get(day) ?? 0);
    if (dayLeft <= 0) continue;
    const weekday = new Date(`${day}T12:00:00Z`).getUTCDay() || 7;
    for (const r of rules.filter((x) => x.weekday === weekday)) {
      for (let m = r.start_min; m + s.lesson_min <= r.end_min; m += s.step_min) {
        const local = `${day}T${minToHm(m)}`;
        const start = fromWarsaw(local);
        if (start < from || start + L > until + L) continue;
        if (start > until) continue;
        if (busy.some((b) => b.start < start + L && b.end > start)) continue;
        slots.push({ start, local, date: day, time: minToHm(m), dayLeft });
      }
    }
  }
  return slots.sort((a, b) => a.start - b.start);
}

/** Wolne terminy pogrupowane po dniach (do wyświetlenia). */
export function groupByDay(slots: Slot[]) {
  const out = new Map<string, Slot[]>();
  for (const s of slots) out.set(s.date, [...(out.get(s.date) ?? []), s]);
  return [...out];
}

// --- Rezerwacja terminów (SQL bez wyścigów) -----------------------------------------------

/**
 * Warunek SQL wstawienia/zmiany terminu: brak nakładania z aktywną rezerwacją (z przerwą) i limit dzienny.
 * Parametry: ?start, ?day; `selfId` (opcjonalnie) pomija własny wpis (zmiana terminu).
 */
function freeSql(s: Settings, selfId?: number) {
  const L = s.lesson_min * 60;
  const B = s.buffer_min * 60;
  const self = selfId ? `AND r.id != ${Math.trunc(selfId)}` : "";
  return `NOT EXISTS (
      SELECT 1 FROM lesson_requests r WHERE ${ACTIVE_SLOT_SQL} ${self}
        AND ((r.start_ts < ?start + ${L + B} AND r.start_ts + ${L + B} > ?start)
          OR (r.reschedule_ts IS NOT NULL AND r.reschedule_ts < ?start + ${L + B} AND r.reschedule_ts + ${L + B} > ?start)))
    AND (SELECT COUNT(*) FROM lesson_requests r WHERE ${ACTIVE_SLOT_SQL} ${self}
           AND (r.day = ?day OR r.reschedule_day = ?day)) < ${Math.trunc(s.max_per_day)}`;
}

/** D1 nie zna nazwanych parametrów w tej postaci: podstawiamy ?start/?day jako liczby/teksty z walidacją. */
function bindFree(sql: string, start: number, day: string) {
  if (!Number.isInteger(start) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Zły termin");
  return sql.replaceAll("?start", String(start)).replaceAll("?day", `'${day}'`);
}

/** Zwolnienie przeterminowanych trzymań (żeby nie blokowały unikalnego indeksu terminu). */
export const releaseStaleHoldsStmt = () =>
  env.DB.prepare(
    `UPDATE lesson_requests SET status = 'cancelled', updated_at = unixepoch()
     WHERE status = 'held' AND hold_expires_at IS NOT NULL AND hold_expires_at < unixepoch() - ${HOLD_GRACE_SEC}`,
  );

/**
 * Trzymanie wszystkich terminów szkicu zakupu na czas płatności, w jednym batchu: albo wszystkie, albo żaden.
 * Zwraca false przy konflikcie (ktoś zajął termin chwilę wcześniej).
 */
export async function holdSlots(
  userId: string,
  draftId: number,
  slots: { start: number; podcastId: string }[],
  holdUntil: number,
): Promise<boolean> {
  const s = await getSettings();
  const stmts: D1PreparedStatement[] = [releaseStaleHoldsStmt()];
  for (const { start, podcastId } of slots) {
    const w = toWarsaw(start);
    stmts.push(
      env.DB.prepare(
        `INSERT INTO lesson_requests (user_id, status, meeting1_at, start_ts, day, draft_id, hold_expires_at, podcast_id, updated_at)
         SELECT ?, 'held', ?, ?, ?, ?, ?, ?, unixepoch() WHERE ${bindFree(freeSql(s), start, w.date)}`,
      ).bind(userId, w.local, start, w.date, draftId, holdUntil, podcastId),
    );
  }
  stmts.push(
    env.DB.prepare(
      "INSERT INTO batch_guard (ok) SELECT (SELECT COUNT(*) FROM lesson_requests WHERE draft_id = ? AND status = 'held') = ?",
    ).bind(draftId, slots.length),
    env.DB.prepare("DELETE FROM batch_guard"),
  );
  try {
    await env.DB.batch(stmts);
    return true;
  } catch (e) {
    if (/CHECK|UNIQUE|constraint/i.test(String(e))) return false;
    throw e;
  }
}

/** Zwolnienie trzymanych terminów szkicu (wygasła albo nieudana płatność). */
export const releaseDraftStmt = (draftId: number) =>
  env.DB.prepare(
    "UPDATE lesson_requests SET status = 'cancelled', updated_at = unixepoch() WHERE draft_id = ? AND status = 'held'",
  ).bind(draftId);

/**
 * Transza, z której pochodzi lekcja rezerwowana z salda: najwcześniej wygasająca ważna transza z wolną lekcją
 * (ta sama kolejność co allocateGrants). Rezerwacja dostaje jej purchase_id (prezent: NULL), żeby odwołanie
 * przez lektora wiedziało, z którego zakupu zwrócić pieniądze.
 */
async function poolGrant(userId: string, podcastId: string) {
  return (await eligibleGrants(userId, podcastId))[0] ?? null;
}

/**
 * Rezerwacja lekcji z salda (prezent, oferta, lekcja zwolniona anulowaniem ≥ 12 h, kolejne lekcje pakietu):
 * od razu umówiona (akceptacja automatyczna, Etap 11). Warunek salda w tym samym zapytaniu.
 */
export async function bookFromPool(userId: string, start: number, podcastId: string): Promise<number | null> {
  const s = await getSettings();
  const w = toWarsaw(start);
  // Lekcja z zamówienia specjalnego tylko do jego podcastów (lib/lessonScope.ts); brak pasującej lekcji = brak rezerwacji.
  const grant = await poolGrant(userId, podcastId);
  if (!grant) return null;
  const purchaseId = grant.purchase_id;
  const row = await env.DB.prepare(
    `INSERT INTO lesson_requests (user_id, status, meeting1_at, start_ts, day, podcast_id, purchase_id, decided_at, updated_at)
     SELECT ?1, 'scheduled', ?2, ?3, ?4, ?5, ?6, unixepoch(), unixepoch()
     WHERE ${bindFree(freeSql(s), start, w.date)}
       AND (SELECT lessons_total - lessons_used FROM lesson_balance WHERE user_id = ?1)
           > (SELECT COUNT(*) FROM lesson_requests WHERE user_id = ?1 AND ${OPEN_LESSON_SQL})
     RETURNING id`,
  )
    .bind(userId, w.local, start, w.date, podcastId, purchaseId)
    .first<{ id: number }>()
    .catch((e) => {
      if (/UNIQUE|constraint/i.test(String(e))) return null;
      throw e;
    });
  return row?.id ?? null;
}

/**
 * Zmiana terminu przez kursanta (Etap 11): bez akceptacji lektora i bez limitu, najpóźniej 12 h przed lekcją.
 * Lekcja odwołana przez lektora (tutor_cancelled): nowy termin bez progu 12 h; okno zakupu przesuwa się
 * o czas oczekiwania na wybór (wstrzymanie okna z winy Jagadam).
 */
export async function moveBooking(userId: string, id: number, start: number): Promise<boolean> {
  const s = await getSettings();
  const w = toWarsaw(start);
  // Stan przed zmianą: po odwołaniu przez lektora okno zakupu przesuwamy o czas oczekiwania (tylko raz,
  // przy tym wyborze; tutor_cancelled_at zostaje w wierszu jako historia).
  const before = await env.DB.prepare("SELECT status, tutor_cancelled_at, purchase_id FROM lesson_requests WHERE id = ? AND user_id = ?")
    .bind(id, userId)
    .first<{ status: string; tutor_cancelled_at: number | null; purchase_id: number | null }>();
  if (!before || !["scheduled", "tutor_cancelled"].includes(before.status)) return false;
  const res = await env.DB.prepare(
    `UPDATE lesson_requests SET meeting1_at = ?, start_ts = ?, day = ?, status = 'scheduled',
       reschedule_count = reschedule_count + (status = 'scheduled'), decided_at = unixepoch(), updated_at = unixepoch()
     WHERE id = ? AND user_id = ? AND status = ?
       AND (status = 'tutor_cancelled' OR start_ts - unixepoch() >= ${CANCEL_NOTICE_SEC})
       AND ${bindFree(freeSql(s, id), start, w.date)}
     RETURNING id`,
  )
    .bind(w.local, start, w.date, id, userId, before.status)
    .first<{ id: number }>()
    .catch((e) => {
      if (/UNIQUE|constraint/i.test(String(e))) return null;
      throw e;
    });
  if (!res) return false;
  await recordEvent({ bookingId: id, userId, kind: "rescheduled", actor: "student", actorUserId: userId, note: w.local });
  if (before.status === "tutor_cancelled" && before.tutor_cancelled_at) {
    await pauseWindow(userId, before.purchase_id, Math.floor(Date.now() / 1000) - before.tutor_cancelled_at);
  }
  return true;
}

/**
 * Wstrzymanie okna z winy Jagadam: transze zakupu (bez zakupu: wszystkie ważne transze kursanta) kończą się
 * o `seconds` później. Nie liczy się do limitu przedłużeń na prośbę kursanta.
 */
export async function pauseWindow(userId: string, purchaseId: number | null, seconds: number) {
  if (!(seconds > 0)) return;
  await env.DB.prepare(
    `UPDATE lesson_grants SET expires_at = expires_at + ?1
     WHERE user_id = ?2 AND qty > expired AND ((?3 IS NULL AND expires_at > unixepoch() - ?1) OR purchase_id = ?3)`,
  )
    .bind(Math.trunc(seconds), userId, purchaseId)
    .run();
}

export { CANCEL_NOTICE_SEC };
