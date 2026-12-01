import Link from "next/link";
import type { Slot } from "@/lib/calendar";
import type { T } from "@/lib/sanity";
import { addDays, toWarsaw } from "@/lib/tz";

/**
 * Wybór terminu w widoku tygodnia (pn–nd) z przełączaniem tygodni strzałkami. Bez JS i bez bibliotek:
 * zwykłe pola formularza (checkbox przy kilku lekcjach, radio przy jednej) ostylowane jak kafelki.
 * Przełączanie tygodni: przy formularzu GET (zakup) przycisk submit `tydzien` – wybory z innych tygodni
 * idą dalej jako ukryte pola; przy formularzu POST (umawianie z konta) zwykły link.
 */
type Props = {
  slots: Slot[];
  /** Dni tygodnia z godzinami pracy (1 = poniedziałek … 7 = niedziela); pozostałe: „Nieczynne”. */
  workdays: Set<number>;
  week: number;
  selected: number[];
  type: "checkbox" | "radio";
  t: T;
  /** Link do tygodnia (formularz POST); bez niego przyciski submit `tydzien` (formularz GET). */
  weekHref?: (week: number) => string;
  /** Ile terminów trzeba wybrać (licznik przy kilku lekcjach). */
  need?: number;
};

const dayNo = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
const dayHead = new Intl.DateTimeFormat("pl-PL", { weekday: "short", timeZone: "UTC" });

/** Poniedziałek bieżącego tygodnia (czas Warszawy) i numer tygodnia terminu liczony od niego. */
export function weekOf(start: number, now = Math.floor(Date.now() / 1000)) {
  const today = toWarsaw(now);
  const monday = addDays(today.date, 1 - today.weekday);
  return Math.floor((dayNo(toWarsaw(start).date) - dayNo(monday)) / 7);
}

export default function SlotWeek({ slots, workdays, week, selected, type, t, weekHref, need }: Props) {
  const now = Math.floor(Date.now() / 1000);
  const today = toWarsaw(now);
  const monday = addDays(today.date, 1 - today.weekday);
  const lastWeek = slots.length ? weekOf(slots[slots.length - 1].start, now) : 0;
  const w = Math.min(Math.max(0, week), lastWeek);
  const first = addDays(monday, w * 7);
  const days = Array.from({ length: 7 }, (_, i) => addDays(first, i));
  const byDay = new Map<string, Slot[]>();
  for (const s of slots) if (days.includes(s.date)) byDay.set(s.date, [...(byDay.get(s.date) ?? []), s]);
  const chosen = new Set(selected);
  const label = `${days[0].slice(8, 10)}.${days[0].slice(5, 7)} – ${days[6].slice(8, 10)}.${days[6].slice(5, 7)}.${days[6].slice(0, 4)}`;

  const nav = (target: number, text: string, disabled: boolean) =>
    weekHref ? (
      disabled ? (
        <span className="week-arrow" aria-disabled="true">
          {text}
        </span>
      ) : (
        <Link className="week-arrow" href={weekHref(target)}>
          {text}
        </Link>
      )
    ) : (
      <button type="submit" className="week-arrow" name="tydzien" value={target} disabled={disabled} formNoValidate>
        {text}
      </button>
    );

  return (
    <div className="week">
      <div className="week-nav">
        {nav(w - 1, `‹ ${t("slots.prev")}`, w <= 0)}
        <strong>{label}</strong>
        {nav(w + 1, `${t("slots.next")} ›`, w >= lastWeek)}
      </div>
      {need !== undefined && <p className="muted">{t("slots.selected", { n: selected.length, need })}</p>}
      <div className="week-grid">
        {days.map((day) => {
          const weekday = new Date(`${day}T12:00:00Z`).getUTCDay() || 7;
          const list = byDay.get(day) ?? [];
          return (
            <div key={day} className="week-day">
              <div className="day-head">
                <strong>{dayHead.format(new Date(`${day}T12:00:00Z`))}</strong>
                <br />
                {day.slice(8, 10)}.{day.slice(5, 7)}
              </div>
              {list.length === 0 ? (
                <p className="day-off">{t(workdays.has(weekday) ? "slots.none" : "slots.closed")}</p>
              ) : (
                list.map((s) => (
                  <label key={s.start} className="slot">
                    <input type={type} name="slot" value={s.start} defaultChecked={chosen.has(s.start)} required={type === "radio"} />
                    <span>{s.time}</span>
                  </label>
                ))
              )}
            </div>
          );
        })}
      </div>
      {/* Wybory z innych tygodni (formularz GET): przechodzą dalej przy zmianie tygodnia i przy „Dalej”. */}
      {type === "checkbox" &&
        selected
          .filter((s) => !days.includes(toWarsaw(s).date))
          .map((s) => <input key={s} type="hidden" name="slot" value={s} />)}
    </div>
  );
}
