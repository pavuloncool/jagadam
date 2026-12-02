"use client";

import { useEffect, useRef } from "react";
import { compatibleSlots, type SlotLite } from "@/lib/slotConflicts";

/**
 * Wybór kilku terminów (pakiety): po każdym zaznaczeniu ukrywa godziny kolidujące z już wybranymi
 * (za blisko albo ponad limit dnia), odznaczenie je przywraca. Ta sama reguła co na serwerze
 * (lib/slotConflicts.ts); serwer filtruje też przy przełączaniu tygodni, więc bez JS działa po „Dalej”/tygodniu.
 * Aktualizuje licznik wybranych (`[data-count]`). Dane z atrybutów `data-start`, `data-date`, `data-day-left`.
 */
export default function SlotConflicts({ spanSec }: { spanSec: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const root = ref.current?.closest(".week");
    if (!root) return;
    const lite = (el: HTMLElement): SlotLite => ({
      start: Number(el.dataset.start),
      date: el.dataset.date ?? "",
      dayLeft: Number(el.dataset.dayLeft),
    });
    const update = () => {
      const boxes = [...root.querySelectorAll<HTMLInputElement>('.slot input[type="checkbox"]')];
      const others = [...root.querySelectorAll<HTMLInputElement>('input[type="hidden"][name="slot"]')];
      const selected = [...boxes.filter((b) => b.checked), ...others].map(lite);
      const visible = new Set(compatibleSlots(boxes.map(lite), selected, spanSec).map((s) => s.start));
      for (const b of boxes) b.closest<HTMLElement>(".slot")!.hidden = !visible.has(Number(b.dataset.start));
      for (const day of root.querySelectorAll<HTMLElement>(".week-day")) {
        const none = day.querySelector<HTMLElement>("[data-none]");
        if (none) none.hidden = [...day.querySelectorAll<HTMLElement>(".slot")].some((s) => !s.hidden);
      }
      const count = root.querySelector<HTMLElement>("[data-count]");
      if (count) count.textContent = String(selected.length);
    };
    update();
    root.addEventListener("change", update);
    return () => root.removeEventListener("change", update);
  }, [spanSec]);
  return <span ref={ref} hidden />;
}
