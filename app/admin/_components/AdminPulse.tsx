"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AdminPulse as Pulse } from "@/lib/adminPulse";

const INTERVAL_MS = 60_000;
const TITLE_PREFIX = /^\(\d+\)\s*/;

type Labels = { home: string; title: string; bookings: string; leads: string; review: string; disputes: string; purchase: string; refresh: string };

const fill = (s: string, n: number) => s.replace("{n}", String(n));
const actionable = (p: Pulse) => p.bookings + p.leads + p.review + p.disputes;

/**
 * Otwarta karta panelu sama sprawdza co minutę (i od razu po powrocie do karty), czy coś przybyło:
 * pasek z nowymi sprawami i licznik w tytule karty. Strony nie odświeża sama, żeby nie zgubić wpisanego formularza.
 */
export function AdminPulse({ initial, labels }: { initial: Pulse; labels: Labels }) {
  const router = useRouter();
  const pathname = usePathname();
  const [baseline, setBaseline] = useState(initial);
  const [pulse, setPulse] = useState(initial);
  const busy = useRef(false);

  // Po „Odśwież” (albo przejściu w panelu) layout dostaje nowy stan z serwera: to jest nowa linia odniesienia.
  useEffect(() => {
    setBaseline(initial);
    setPulse(initial);
  }, [initial]);

  const check = useCallback(async () => {
    if (busy.current || document.visibilityState !== "visible") return;
    busy.current = true;
    try {
      const res = await fetch("/api/admin/pulse", { cache: "no-store" });
      if (res.ok) setPulse(await res.json());
    } catch {
      // brak sieci: spróbujemy przy następnym sprawdzeniu
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    const id = setInterval(check, INTERVAL_MS);
    const onVisible = () => void check();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [check]);

  // Licznik spraw do załatwienia w tytule karty (widać go na zakładce i w przełączniku kart w telefonie).
  const count = actionable(pulse);
  useEffect(() => {
    const base = document.title.replace(TITLE_PREFIX, "").trim() || labels.home;
    document.title = count > 0 ? `(${count}) ${base}` : base;
  }, [count, pathname, labels.home]);

  const newPurchase = pulse.lastPurchaseId > baseline.lastPurchaseId;
  const changed =
    newPurchase ||
    pulse.bookings > baseline.bookings ||
    pulse.leads > baseline.leads ||
    pulse.review > baseline.review ||
    pulse.disputes > baseline.disputes;
  if (!changed) return null;

  return (
    <div className="notice pulse" role="status">
      <strong>{labels.title}</strong>
      <ul>
        {newPurchase && <li>{labels.purchase}</li>}
        {pulse.bookings > 0 && (
          <li>
            <Link href="/admin/kalendarz">{fill(labels.bookings, pulse.bookings)}</Link>
          </li>
        )}
        {pulse.leads > 0 && (
          <li>
            <Link href="/admin/zapytania">{fill(labels.leads, pulse.leads)}</Link>
          </li>
        )}
        {pulse.review > 0 && <li>{fill(labels.review, pulse.review)}</li>}
        {pulse.disputes > 0 && <li>{fill(labels.disputes, pulse.disputes)}</li>}
      </ul>
      <button type="button" onClick={() => router.refresh()}>
        {labels.refresh}
      </button>
    </div>
  );
}
