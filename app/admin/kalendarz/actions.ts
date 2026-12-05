"use server";

import { env } from "cloudflare:workers";
import { redirect } from "next/navigation";
import { assertAdmin } from "@/lib/admin";
import { cancelByTutor, markNoShow, settleBooking, type TutorCancelReason } from "@/lib/bookings";
import { fromWarsaw, hmToMin, isLocalTime } from "@/lib/tz";

const back = (params: Record<string, string>) => `/admin/kalendarz?${new URLSearchParams(params)}`;
const int = (v: FormDataEntryValue | null, min: number, max: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

/** Ustawienia: krok siatki, przerwa, limit dzienny, minimalne wyprzedzenie. */
export async function saveSettings(form: FormData) {
  await assertAdmin();
  const step = int(form.get("step"), 5, 120);
  const buffer = int(form.get("buffer"), 0, 180);
  const max = int(form.get("max"), 1, 20);
  const lead = int(form.get("lead"), 0, 336);
  if (step === null || buffer === null || max === null || lead === null) redirect(back({ error: "admin.calendar.errSettings" }));
  await env.DB.prepare(
    "UPDATE schedule_settings SET step_min = ?, buffer_min = ?, max_per_day = ?, lead_hours = ?, updated_at = unixepoch() WHERE id = 1",
  )
    .bind(step, buffer, max, lead)
    .run();
  redirect(back({ ok: "admin.calendar.saved" }));
}

/** Godziny pracy: dzień tygodnia i przedział „HH:MM–HH:MM” (czas Warszawy). */
export async function addRule(form: FormData) {
  await assertAdmin();
  const weekday = int(form.get("weekday"), 1, 7);
  const start = hmToMin(String(form.get("from") ?? ""));
  const end = hmToMin(String(form.get("to") ?? "")) || (String(form.get("to")) === "24:00" ? 1440 : NaN);
  if (weekday === null || !(start >= 0) || !(end > start)) redirect(back({ error: "admin.calendar.errRule" }));
  await env.DB.prepare("INSERT INTO schedule_rules (weekday, start_min, end_min) VALUES (?, ?, ?)").bind(weekday, start, end).run();
  redirect(back({ ok: "admin.calendar.saved" }));
}

export async function deleteRule(id: number) {
  await assertAdmin();
  await env.DB.prepare("DELETE FROM schedule_rules WHERE id = ?").bind(id).run();
  redirect(back({ ok: "admin.calendar.saved" }));
}

/** Wyjątek (urlop, wolne godziny): od–do w czasie Warszawy. */
export async function addException(form: FormData) {
  await assertAdmin();
  const from = form.get("from");
  const to = form.get("to");
  if (!isLocalTime(from) || !isLocalTime(to) || to <= from) redirect(back({ error: "admin.calendar.errException" }));
  const note = String(form.get("note") ?? "").trim().slice(0, 200) || null;
  await env.DB.prepare(
    "INSERT INTO schedule_exceptions (start_local, end_local, start_ts, end_ts, note) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(from, to, fromWarsaw(from), fromWarsaw(to), note)
    .run();
  redirect(back({ ok: "admin.calendar.saved" }));
}

export async function deleteException(id: number) {
  await assertAdmin();
  await env.DB.prepare("DELETE FROM schedule_exceptions WHERE id = ?").bind(id).run();
  redirect(back({ ok: "admin.calendar.saved" }));
}

/**
 * Lektor odwołuje lekcję („Odwołaj” przed lekcją, „Lektor nieobecny” po czasie): lekcja nie przepada, kursant
 * wybiera w „Moje konto” nowy termin albo zwrot za tę lekcję; okno zakupu wstrzymane do wyboru.
 */
export async function tutorCancel(id: number, reason: TutorCancelReason) {
  const admin = await assertAdmin();
  const ok = await cancelByTutor(id, reason === "tutor_absent" ? "tutor_absent" : "tutor", { userId: admin.user.id });
  redirect(back(ok ? { ok: "admin.calendar.tutorCancelled" } : { error: "admin.calendar.errState" }));
}

/** Nieobecność kursanta (lektor czekał LATE_GRACE_MIN): lekcja przepada, kursant dostaje e-mail od razu. */
export async function noShow(id: number) {
  const admin = await assertAdmin();
  const ok = await markNoShow(id, { userId: admin.user.id });
  redirect(back(ok ? { ok: "admin.calendar.noShowDone" } : { error: "admin.calendar.errState" }));
}

/** „Odbyta (rozlicz teraz)” przed automatycznym rozliczeniem: to samo co cron (lekcja zużyta, e-mail z 72 h na zgłoszenie). */
export async function complete(id: number) {
  const admin = await assertAdmin();
  const ok = await settleBooking(id, { userId: admin.user.id });
  redirect(back(ok ? { ok: "admin.lessons.used" } : { error: "admin.calendar.errState" }));
}
