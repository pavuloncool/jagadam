import ICAL from "ical.js";
import { fromWarsaw } from "@/lib/tz";

/**
 * Zajętość z kalendarza (prywatny adres iCal Google): przedziały [start, end) w sekundach UTC.
 * Obsługuje strefy (VTIMEZONE z pliku), wydarzenia całodniowe, cykliczne (RRULE, EXDATE, wyjątki
 * RECURRENCE-ID), pomija odwołane (STATUS:CANCELLED) i oznaczone jako „wolny” (TRANSP:TRANSPARENT).
 */
export type Busy = { start: number; end: number };

export function parseBusy(ics: string, from: number, to: number): Busy[] {
  const root = new ICAL.Component(ICAL.parse(ics));
  for (const tz of root.getAllSubcomponents("vtimezone")) ICAL.TimezoneService.register(tz);

  const busy: Busy[] = [];
  const vevents = root.getAllSubcomponents("vevent");
  // Wyjątki z RECURRENCE-ID dołączamy do wydarzenia głównego (ical.js liczy wtedy przesunięte wystąpienia).
  const masters = new Map<string, ICAL.Event>();
  const exceptions: ICAL.Event[] = [];
  for (const v of vevents) {
    const ev = new ICAL.Event(v);
    if (ev.isRecurrenceException()) exceptions.push(ev);
    else masters.set(ev.uid, ev);
  }
  for (const ex of exceptions) masters.get(ex.uid)?.relateException(ex);

  const blocks = (comp: ICAL.Component) => {
    if (String(comp.getFirstPropertyValue("status") ?? "").toUpperCase() === "CANCELLED") return false;
    return String(comp.getFirstPropertyValue("transp") ?? "OPAQUE").toUpperCase() !== "TRANSPARENT";
  };
  // Całodniowe i „pływające” (bez strefy) wydarzenia liczymy w czasie Warszawy.
  const epoch = (t: ICAL.Time) => {
    if (t.isDate) return fromWarsaw(`${t.toString().slice(0, 10)}T00:00`);
    if (!t.zone || t.zone.tzid === "floating") return fromWarsaw(t.toString().slice(0, 16));
    return t.toUnixTime();
  };
  const push = (s: ICAL.Time, e: ICAL.Time) => {
    const start = epoch(s);
    const end = epoch(e);
    if (end > from && start < to) busy.push({ start, end });
  };

  for (const ev of masters.values()) {
    if (!ev.isRecurring()) {
      if (blocks(ev.component)) push(ev.startDate, ev.endDate);
      continue;
    }
    const it = ev.iterator();
    for (let next = it.next(), guard = 0; next && guard < 5000; next = it.next(), guard++) {
      if (epoch(next) >= to) break;
      const occ = ev.getOccurrenceDetails(next);
      if (!blocks(occ.item.component)) continue;
      push(occ.startDate, occ.endDate);
    }
  }
  return busy.sort((a, b) => a.start - b.start);
}
