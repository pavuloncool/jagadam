import { env } from "cloudflare:workers";
import { parseBusy, type Busy } from "@/lib/ical";
import { ACTIVE_SLOT_SQL, HOLD_GRACE_SEC } from "@/lib/lessonStatus";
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

// --- Google Calendar (prywatny adres iCal, tylko odczyt) -----------------------------------

export class CalendarUnavailable extends Error {}

const ICS_TTL_MS = 5 * 60_000;
let icsCache: { at: number; text: string } | undefined;

/** Treść iCal z pamięci (5 min) albo z sieci. Adres jest sekretem: nie trafia do logów. */
async function loadIcs({ fresh = false } = {}): Promise<string | null> {
  const url = env.GOOGLE_CALENDAR_ICS_URL;
  if (!url) {
    // Lokalnie bez sekretu: kalendarz bez wydarzeń (z ostrzeżeniem). Na produkcji brak sekretu = blokada.
    if (env.BETTER_AUTH_URL?.startsWith("http://localhost")) {
      console.warn("[calendar] brak GOOGLE_CALENDAR_ICS_URL – lokalnie bez zajętości z Google");
      return null;
    }
    throw new CalendarUnavailable("Brak GOOGLE_CALENDAR_ICS_URL");
  }
  if (!fresh && icsCache && Date.now() - icsCache.at < ICS_TTL_MS) return icsCache.text;
  let res: Response;
  // Do diagnozy bez ujawniania sekretu: host i końcówka ścieżki (bez części tajnej).
  let shape = "zły adres";
  try {
    const u = new URL(url.trim());
    shape = `${u.protocol}//${u.host}/…${u.pathname.slice(-11)}`;
  } catch {
    throw new CalendarUnavailable(`iCal: to nie jest adres URL (${url.length} znaków)`);
  }
  // cache: "no-store" omija pamięć danych vinext (podmieniony fetch), tak jak przy zapytaniach do Sanity.
  try {
    res = await fetch(url.trim(), { cache: "no-store" });
  } catch (e) {
    // Komunikat błędu bez sekretu: adres (także zakodowany) zamieniamy na skrót.
    const msg = String((e as Error)?.message ?? "").replaceAll(url.trim(), shape).replaceAll(encodeURI(url.trim()), shape).slice(0, 200);
    throw new CalendarUnavailable(`iCal: błąd sieci (${(e as Error)?.name ?? "?"}: ${msg}) · ${shape}`);
  }
  if (!res.ok) throw new CalendarUnavailable(`iCal: HTTP ${res.status} · ${shape}`);
  const text = await res.text();
  if (!text.includes("BEGIN:VCALENDAR")) {
    throw new CalendarUnavailable(`iCal: odpowiedź nie jest kalendarzem (${res.headers.get("content-type") ?? "?"}, ${text.length} B) · ${shape}`);
  }
  icsCache = { at: Date.now(), text };
  return text;
}

/** Zajętość z Google w przedziale [from, to). Rzuca CalendarUnavailable przy błędzie. */
export async function googleBusy(from: number, to: number): Promise<Busy[]> {
  const ics = await loadIcs();
  if (!ics) return [];
  try {
    return parseBusy(ics, from, to);
  } catch (e) {
    console.error("[calendar] iCal: błąd parsowania", e);
    throw new CalendarUnavailable("iCal: błąd parsowania");
  }
}

/**
 * Stan kalendarza Google dla panelu: ok / brak sekretu / błąd (z przyczyną techniczną, bez adresu),
 * a przy ok: kiedy pobrano plik, ile ma wydarzeń i zajętość na najbliższe 14 dni (same godziny, bez tytułów).
 * `fresh` pomija 5-minutową pamięć (przycisk „Pobierz teraz”).
 */
export async function calendarStatus({ fresh = false } = {}): Promise<{
  status: "ok" | "missing" | "error";
  reason?: string;
  fetchedAt?: number;
  events?: number;
  busy?: Busy[];
}> {
  if (!env.GOOGLE_CALENDAR_ICS_URL) return { status: "missing" };
  try {
    const ics = await loadIcs({ fresh });
    const now = Math.floor(Date.now() / 1000);
    return {
      status: "ok",
      fetchedAt: Math.floor((icsCache?.at ?? Date.now()) / 1000),
      events: ics ? (ics.match(/BEGIN:VEVENT/g) ?? []).length : 0,
      busy: ics ? parseBusy(ics, now, now + 14 * 86400) : [],
    };
  } catch (e) {
    const reason = e instanceof CalendarUnavailable ? e.message : "nieznany błąd";
    console.error("[calendar]", reason);
    return { status: "error", reason };
  }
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

export type Slot = { start: number; local: string; date: string; time: string };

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
    if ((perDay.get(day) ?? 0) >= s.max_per_day) continue;
    const weekday = new Date(`${day}T12:00:00Z`).getUTCDay() || 7;
    for (const r of rules.filter((x) => x.weekday === weekday)) {
      for (let m = r.start_min; m + s.lesson_min <= r.end_min; m += s.step_min) {
        const local = `${day}T${minToHm(m)}`;
        const start = fromWarsaw(local);
        if (start < from || start + L > until + L) continue;
        if (start > until) continue;
        if (busy.some((b) => b.start < start + L && b.end > start)) continue;
        slots.push({ start, local, date: day, time: minToHm(m) });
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
export async function holdSlots(userId: string, draftId: number, starts: number[], holdUntil: number): Promise<boolean> {
  const s = await getSettings();
  const stmts: D1PreparedStatement[] = [releaseStaleHoldsStmt()];
  for (const start of starts) {
    const w = toWarsaw(start);
    stmts.push(
      env.DB.prepare(
        `INSERT INTO lesson_requests (user_id, status, meeting1_at, start_ts, day, draft_id, hold_expires_at, updated_at)
         SELECT ?, 'held', ?, ?, ?, ?, ?, unixepoch() WHERE ${bindFree(freeSql(s), start, w.date)}`,
      ).bind(userId, w.local, start, w.date, draftId, holdUntil),
    );
  }
  stmts.push(
    env.DB.prepare(
      "INSERT INTO batch_guard (ok) SELECT (SELECT COUNT(*) FROM lesson_requests WHERE draft_id = ? AND status = 'held') = ?",
    ).bind(draftId, starts.length),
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
 * Rezerwacja lekcji z puli (prezent, oferta, lekcja zwolniona anulowaniem ≥ 24 h): czeka na akceptację.
 * Warunek salda: wolna lekcja (saldo − otwarte wpisy > 0) sprawdzany w tym samym zapytaniu.
 */
export async function bookFromPool(userId: string, start: number): Promise<boolean> {
  const s = await getSettings();
  const w = toWarsaw(start);
  const res = await env.DB.prepare(
    `INSERT INTO lesson_requests (user_id, status, meeting1_at, start_ts, day, approval_deadline, updated_at)
     SELECT ?1, 'pending', ?2, ?3, ?4, unixepoch() + ?5, unixepoch()
     WHERE ${bindFree(freeSql(s), start, w.date)}
       AND (SELECT lessons_total - lessons_used FROM lesson_balance WHERE user_id = ?1)
           > (SELECT COUNT(*) FROM lesson_requests WHERE user_id = ?1 AND status IN ('new', 'pending', 'scheduled'))`,
  )
    .bind(userId, w.local, start, w.date, s.approval_hours * 3600)
    .run()
    .catch((e) => {
      if (/UNIQUE|constraint/i.test(String(e))) return { meta: { changes: 0 } };
      throw e;
    });
  return res.meta.changes === 1;
}

/** Prośba o zmianę terminu: najwcześniej 24 h przed lekcją, raz na lekcję; stary termin obowiązuje do decyzji. */
export async function requestReschedule(userId: string, id: number, start: number): Promise<boolean> {
  const s = await getSettings();
  const w = toWarsaw(start);
  const res = await env.DB.prepare(
    `UPDATE lesson_requests SET reschedule_to = ?, reschedule_ts = ?, reschedule_day = ?,
       reschedule_count = reschedule_count + 1, updated_at = unixepoch()
     WHERE id = ? AND user_id = ? AND status = 'scheduled' AND reschedule_count = 0 AND reschedule_ts IS NULL
       AND start_ts - unixepoch() >= 86400
       AND ${bindFree(freeSql(s, id), start, w.date)}`,
  )
    .bind(w.local, start, w.date, id, userId)
    .run()
    .catch((e) => {
      if (/UNIQUE|constraint/i.test(String(e))) return { meta: { changes: 0 } };
      throw e;
    });
  return res.meta.changes === 1;
}

export const CANCEL_NOTICE_SEC = 24 * 3600;
