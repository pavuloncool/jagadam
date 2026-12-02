import Link from "next/link";
import type { Slot } from "@/lib/calendar";
import type { T } from "@/lib/sanity";
import { addDays, toWarsaw } from "@/lib/tz";
import SlotConflicts from "./SlotConflicts";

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
  /**
   * Wybór kilku terminów: odstęp lekcja + przerwa (s). Kolidujące godziny są ukrywane od razu w przeglądarce
   * (SlotConflicts); `slots` przychodzą już przefiltrowane na serwerze względem `selected`.
   */
  spanSec?: number;
  /** Wybrane terminy (także z innych tygodni) z dniem i limitem – do ukrytych pól. */
  selectedSlots?: Slot[];
};

const dayNo = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
const dayHead = new Intl.DateTimeFormat("pl-PL", { weekday: "short", timeZone: "UTC" });

/** Poniedziałek bieżącego tygodnia (czas Warszawy) i numer tygodnia terminu liczony od niego. */
export function weekOf(start: number, now = Math.floor(Date.now() / 1000)) {
  const today = toWarsaw(now);
  const monday = addDays(today.date, 1 - today.weekday);
  return Math.floor((dayNo(toWarsaw(start).date) - dayNo(monday)) / 7);
}

export default function SlotWeek({ slots, workdays, week, selected, type, t, weekHref, need, spanSec, selectedSlots }: Props) {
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
      {need !== undefined && (
        <p className="muted">
          {/* Liczba w osobnym elemencie, żeby SlotConflicts mogła ją podmienić po zaznaczeniu. */}
          {t("slots.selected", { n: "\u0000", need })
            .split("\u0000")
            .flatMap((part, i) => (i === 0 ? [part] : [<span key={i} data-count>{selected.length}</span>, part]))}
        </p>
      )}
      {spanSec !== undefined && type === "checkbox" && <SlotConflicts spanSec={spanSec} />}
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
              {list.length === 0 && !workdays.has(weekday) ? (
                <p className="day-off">{t("slots.closed")}</p>
              ) : (
                <>
                  <p className="day-off" data-none hidden={list.length > 0}>
                    {t("slots.none")}
                  </p>
                  {list.map((s) => (
                  <label key={s.start} className="slot">
                    <input
                      type={type}
                      name="slot"
                      value={s.start}
                      defaultChecked={chosen.has(s.start)}
                      required={type === "radio"}
                      data-start={s.start}
                      data-date={s.date}
                      data-day-left={s.dayLeft}
                    />
                    <span>{s.time}</span>
                  </label>
                  ))}
                </>
              )}
            </div>
          );
        })}
      </div>
      {/* Wybory z innych tygodni (formularz GET): przechodzą dalej przy zmianie tygodnia i przy „Dalej”. */}
      {type === "checkbox" &&
        selected
          .filter((s) => !days.includes(toWarsaw(s).date))
          .map((s) => {
            const full = selectedSlots?.find((x) => x.start === s);
            return <input key={s} type="hidden" name="slot" value={s} data-start={s} data-date={full?.date} data-day-left={full?.dayLeft} />;
          })}
    </div>
  );
}
