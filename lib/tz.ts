/**
 * Czas lokalny Warszawy (grafik, terminy lekcji) ↔ UTC (sekundy Unix). Bez bibliotek: Intl na Workers.
 * Format lokalny: „YYYY-MM-DDTHH:MM” (jak w polu datetime-local).
 */
export const TZ = "Europe/Warsaw";

const parts = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  weekday: "short",
  hourCycle: "h23",
});

const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** UTC (s) → części czasu warszawskiego. weekday: 1 = poniedziałek … 7 = niedziela. */
export function toWarsaw(epoch: number) {
  const p = Object.fromEntries(parts.formatToParts(new Date(epoch * 1000)).map((x) => [x.type, x.value]));
  const date = `${p.year}-${p.month}-${p.day}`;
  const time = `${p.hour}:${p.minute}`;
  return { date, time, local: `${date}T${time}`, weekday: WEEKDAYS[p.weekday as string] ?? 0 };
}

/** Przesunięcie Warszawy względem UTC (s) w danej chwili. */
function offsetAt(epoch: number) {
  const w = toWarsaw(epoch);
  return Date.parse(`${w.local}:00Z`) / 1000 - Math.floor(epoch / 60) * 60;
}

/** Czas lokalny Warszawy → UTC (s). Dla nieistniejącej godziny (zmiana czasu) wynik przesuwa się o godzinę. */
export function fromWarsaw(local: string): number {
  const naive = Date.parse(`${local}:00Z`) / 1000;
  if (Number.isNaN(naive)) throw new Error(`Zły czas lokalny: ${local}`);
  let guess = naive - offsetAt(naive);
  guess = naive - offsetAt(guess);
  return guess;
}

export function isLocalTime(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}:00Z`));
}

/** Data lokalna + n dni („YYYY-MM-DD”). */
export function addDays(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** „HH:MM” → minuty od północy. */
export function hmToMin(hm: string) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm);
  if (!m) return NaN;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : NaN;
}

export const minToHm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
