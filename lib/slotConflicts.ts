/**
 * Kolizje między wybieranymi terminami (zakup z kilkoma lekcjami). Czysta funkcja: używa jej serwer
 * (strona zakupu, `chooseSlots`) i przeglądarka (ukrywanie kolidujących godzin bez przeładowania).
 * Reguła jak w SQL (`freeSql` w lib/calendar.ts): początki co najmniej lekcja + przerwa od siebie
 * i nie więcej lekcji w dniu, niż zostało w limicie dziennym (`dayLeft`).
 */
export type SlotLite = { start: number; date: string; dayLeft: number };

/** Czy zestaw wybranych terminów jest poprawny (bez nakładania i w limicie dziennym). */
export function selectionOk(selected: SlotLite[], spanSec: number): boolean {
  const sorted = [...selected].sort((a, b) => a.start - b.start);
  const perDay = new Map<string, number>();
  for (const [i, s] of sorted.entries()) {
    if (i > 0 && s.start - sorted[i - 1].start < spanSec) return false;
    const n = (perDay.get(s.date) ?? 0) + 1;
    if (n > s.dayLeft) return false;
    perDay.set(s.date, n);
  }
  return true;
}

/** Terminy do pokazania: wybrane oraz te, które nie kolidują z żadnym wybranym i mieszczą się w limicie dnia. */
export function compatibleSlots<S extends SlotLite>(free: S[], selected: SlotLite[], spanSec: number): S[] {
  const chosen = new Set(selected.map((s) => s.start));
  const perDay = new Map<string, number>();
  for (const s of selected) perDay.set(s.date, (perDay.get(s.date) ?? 0) + 1);
  return free.filter(
    (f) =>
      chosen.has(f.start) ||
      ((perDay.get(f.date) ?? 0) < f.dayLeft && selected.every((s) => Math.abs(s.start - f.start) >= spanSec)),
  );
}
