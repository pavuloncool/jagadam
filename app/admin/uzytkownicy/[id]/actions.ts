"use server";

import { env } from "cloudflare:workers";
import { redirect } from "next/navigation";
import { assertAdmin } from "@/lib/admin";
import { getPodcast } from "@/lib/sanity";

const back = (userId: string, params: Record<string, string>) =>
  `/admin/uzytkownicy/${userId}?${new URLSearchParams(params)}`;

/** Ręczne nadanie podcastu jako prezent (source = gift). */
export async function giftPodcast(userId: string, form: FormData) {
  await assertAdmin();
  const podcastId = String(form.get("podcastId") ?? "");
  if (!podcastId || !(await getPodcast(podcastId, { fresh: true }))) {
    redirect(back(userId, { error: "admin.gift.errPodcast" }));
  }
  const res = await env.DB.prepare(
    "INSERT OR IGNORE INTO entitlements (user_id, podcast_id, source) VALUES (?, ?, 'gift')",
  )
    .bind(userId, podcastId)
    .run();
  redirect(back(userId, { ok: res.meta.changes ? "admin.gift.podcastDone" : "admin.gift.podcastAlready" }));
}

/** Odebranie prezentu. Dostępy z zakupu i demo zmienia tylko webhook/system, nie ten przycisk. */
export async function revokeGift(userId: string, podcastId: string) {
  await assertAdmin();
  await env.DB.prepare("DELETE FROM entitlements WHERE user_id = ? AND podcast_id = ? AND source = 'gift'")
    .bind(userId, podcastId)
    .run();
  redirect(back(userId, { ok: "admin.gift.revoked" }));
}

/** Dodanie lekcji (50'+30') do salda jako prezent. Liczba ujemna koryguje saldo w dół. */
export async function giftLessons(userId: string, form: FormData) {
  await assertAdmin();
  const n = Number(form.get("lessons"));
  if (!Number.isInteger(n) || n === 0 || Math.abs(n) > 50) redirect(back(userId, { error: "admin.gift.errLessons" }));
  const row = await env.DB.prepare("SELECT lessons_total, lessons_used FROM lesson_balance WHERE user_id = ?")
    .bind(userId)
    .first<{ lessons_total: number; lessons_used: number }>();
  if ((row?.lessons_total ?? 0) + n < (row?.lessons_used ?? 0)) redirect(back(userId, { error: "admin.gift.errBelowUsed" }));
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO lesson_balance (user_id, lessons_total) VALUES (?, ?)
       ON CONFLICT(user_id) DO UPDATE SET lessons_total = lessons_total + excluded.lessons_total, updated_at = unixepoch()`,
    ).bind(userId, n),
    env.DB.prepare("INSERT INTO lesson_ledger (user_id, kind, delta_total) VALUES (?, 'gift', ?)").bind(userId, n),
  ]);
  redirect(back(userId, { ok: "admin.gift.lessonsDone" }));
}

/** Odnotowanie odbytej lekcji (zwiększa lessons_used). */
export async function useLesson(userId: string) {
  await assertAdmin();
  const [res] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE lesson_balance SET lessons_used = lessons_used + 1, updated_at = unixepoch()
       WHERE user_id = ? AND lessons_used < lessons_total`,
    ).bind(userId),
    env.DB.prepare(
      "INSERT INTO lesson_ledger (user_id, kind, delta_used) SELECT ?, 'used', 1 WHERE changes() = 1",
    ).bind(userId),
  ]);
  redirect(back(userId, res.meta.changes ? { ok: "admin.lessons.used" } : { error: "admin.lessons.errNone" }));
}
