"use server";

import { env } from "cloudflare:workers";
import { redirect } from "next/navigation";
import { assertAdmin } from "@/lib/admin";
import { CAN_SCHEDULE_SQL, isMeetingTime } from "@/lib/lessons";
import { fromWarsaw } from "@/lib/tz";
import { ownsPodcast } from "@/lib/ownedPodcasts";
import { syncSoon } from "@/lib/bookings";
import { isLevel } from "@/lib/level";
import { closeLevelRequests } from "@/lib/levelRequests";
import { refundPurchase, type RefundResult } from "@/lib/refunds";
import { getPodcast } from "@/lib/sanity";
import { allocateGrants, expiresWeeksSql, GIFT_WINDOW_WEEKS, shrinkGrants } from "@/lib/validity";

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

/** Dodanie lekcji (50') do salda jako prezent. Liczba ujemna koryguje saldo w dół. */
export async function giftLessons(userId: string, form: FormData) {
  await assertAdmin();
  const n = Number(form.get("lessons"));
  if (!Number.isInteger(n) || n === 0 || Math.abs(n) > 50) redirect(back(userId, { error: "admin.gift.errLessons" }));
  const row = await env.DB.prepare(
    `SELECT lessons_total, lessons_used,
            (SELECT COUNT(*) FROM lesson_requests WHERE user_id = ? AND status IN ('pending', 'scheduled')) AS scheduled
     FROM lesson_balance WHERE user_id = ?`,
  )
    .bind(userId, userId)
    .first<{ lessons_total: number; lessons_used: number; scheduled: number }>();
  // Saldo nie może spaść poniżej lekcji wykorzystanych + umówionych (umówione najpierw anuluj).
  if ((row?.lessons_total ?? 0) + n < (row?.lessons_used ?? 0) + (row?.scheduled ?? 0)) {
    redirect(back(userId, { error: "admin.gift.errBelowUsed" }));
  }
  // Prezent: nowa transza ważna jak lekcje z zakupu; korekta w dół zabiera z transz (najpierw wolne, najpóźniejsze).
  const grantStmts =
    n > 0
      ? [
          env.DB.prepare(
            `INSERT INTO lesson_grants (user_id, source, qty, expires_at) VALUES (?, 'gift', ?, ${expiresWeeksSql(GIFT_WINDOW_WEEKS)})`,
          ).bind(userId, n),
        ]
      : shrinkGrants(env.DB, await allocateGrants(env.DB, userId), -n);
  await env.DB.batch([
    ...grantStmts,
    env.DB.prepare(
      `INSERT INTO lesson_balance (user_id, lessons_total) VALUES (?, ?)
       ON CONFLICT(user_id) DO UPDATE SET lessons_total = lessons_total + excluded.lessons_total, updated_at = unixepoch()`,
    ).bind(userId, n),
    env.DB.prepare("INSERT INTO lesson_ledger (user_id, kind, delta_total) VALUES (?, 'gift', ?)").bind(userId, n),
  ]);
  redirect(back(userId, { ok: "admin.gift.lessonsDone" }));
}

/**
 * Odnotowanie odbytej lekcji bez wpisanego terminu (zwiększa lessons_used).
 * Lekcje z terminem zamyka `completeLesson`, więc tu nie ruszamy tych, które są umówione.
 */
export async function useLesson(userId: string) {
  await assertAdmin();
  const [res] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE lesson_balance SET lessons_used = lessons_used + 1, updated_at = unixepoch()
       WHERE user_id = ? AND lessons_used < lessons_total
         - (SELECT COUNT(*) FROM lesson_requests WHERE user_id = ? AND status = 'scheduled')`,
    ).bind(userId, userId),
    env.DB.prepare(
      "INSERT INTO lesson_ledger (user_id, kind, delta_used) SELECT ?, 'used', 1 WHERE changes() = 1",
    ).bind(userId),
  ]);
  redirect(back(userId, res.meta.changes ? { ok: "admin.lessons.used" } : { error: "admin.lessons.errNone" }));
}

/**
 * Termin lekcji: z prośby kursanta (requestId) albo nowy wpis (requestId = null).
 * Nie da się umówić więcej lekcji, niż zostało w saldzie.
 */
export async function scheduleLesson(userId: string, requestId: number | null, form: FormData) {
  await assertAdmin();
  const m1 = form.get("meeting1");
  if (!isMeetingTime(m1)) {
    redirect(back(userId, { error: "admin.schedule.errDate" }));
  }
  // Lekcja dotyczy podcastu z konta kursanta. Zmiana samego terminu (potwierdzenie bez pola) zostawia podcast.
  const podcast = form.get("podcast");
  const podcastId = typeof podcast === "string" && podcast ? podcast : null;
  const podcastOk = podcastId
    ? await ownsPodcast(userId, podcastId)
    : !form.has("podcast") && requestId !== null; // potwierdzenie zmiany terminu umówionej lekcji
  if (!podcastOk) redirect(back(userId, { error: "admin.schedule.errPodcast" }));
  // Termin wpisany przez admina: bez akceptacji (od razu umówiony), w kalendarzu jak każda rezerwacja.
  const start = fromWarsaw(m1);
  const day = m1.slice(0, 10);
  const res = await (requestId === null
      ? env.DB.prepare(
          `INSERT INTO lesson_requests (user_id, status, meeting1_at, start_ts, day, podcast_id, updated_at)
           SELECT ?, 'scheduled', ?, ?, ?, ?, unixepoch() WHERE ${CAN_SCHEDULE_SQL}`,
        ).bind(userId, m1, start, day, podcastId, userId, userId)
      : env.DB.prepare(
          `UPDATE lesson_requests SET status = 'scheduled', meeting1_at = ?, start_ts = ?, day = ?,
             podcast_id = COALESCE(?, podcast_id), updated_at = unixepoch()
           WHERE id = ? AND user_id = ? AND (status = 'scheduled' OR (status = 'new' AND ${CAN_SCHEDULE_SQL}))`,
        ).bind(m1, start, day, podcastId, requestId, userId, userId, userId)
    )
    .run()
    .catch((e) => {
      // Ten sam początek co inna rezerwacja (unikalny indeks terminu).
      if (/UNIQUE|constraint/i.test(String(e))) redirect(back(userId, { error: "admin.schedule.errSlot" }));
      throw e;
    });
  if (res.meta.changes) syncSoon();
  redirect(back(userId, res.meta.changes ? { ok: "admin.schedule.done" } : { error: "admin.schedule.errNoLessons" }));
}

/** Lekcja z terminem odbyta: zużywa lekcję z salda (jak „Odnotuj odbytą lekcję”) i zamyka wpis. */
export async function completeLesson(userId: string, requestId: number) {
  await assertAdmin();
  const [res] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE lesson_balance SET lessons_used = lessons_used + 1, updated_at = unixepoch()
       WHERE user_id = ? AND lessons_used < lessons_total
         AND EXISTS (SELECT 1 FROM lesson_requests WHERE id = ? AND user_id = ? AND status = 'scheduled')`,
    ).bind(userId, requestId, userId),
    env.DB.prepare(
      "INSERT INTO lesson_ledger (user_id, kind, delta_used) SELECT ?, 'used', 1 WHERE changes() = 1",
    ).bind(userId),
    env.DB.prepare(
      `UPDATE lesson_requests SET status = 'done', updated_at = unixepoch()
       WHERE id = ? AND user_id = ? AND status = 'scheduled' AND changes() = 1`,
    ).bind(requestId, userId),
  ]);
  redirect(back(userId, res.meta.changes ? { ok: "admin.lessons.used" } : { error: "admin.lessons.errNone" }));
}

/** Anulowanie prośby albo terminu (saldo bez zmian: lekcja wraca do umówienia). */
export async function cancelLessonRequest(userId: string, requestId: number) {
  await assertAdmin();
  await env.DB.prepare(
    `UPDATE lesson_requests SET status = 'cancelled', updated_at = unixepoch()
     WHERE id = ? AND user_id = ? AND status IN ('new', 'pending', 'scheduled')`,
  )
    .bind(requestId, userId)
    .run();
  syncSoon();
  redirect(back(userId, { ok: "admin.schedule.cancelled" }));
}

/** Poziom ustawiony lub potwierdzony przez lektora (np. po lekcji albo teście): poziom potwierdzony. */
export async function verifyLevel(userId: string, form: FormData) {
  await assertAdmin();
  const level = form.get("level");
  if (!isLevel(level)) redirect(back(userId, { error: "admin.level.errInvalid" }));
  const now = new Date().toISOString();
  await env.DB.prepare(
    "UPDATE users SET level = ?, levelDeclaredAt = COALESCE(levelDeclaredAt, ?), levelVerifiedAt = ? WHERE id = ?",
  )
    .bind(level, now, now, userId)
    .run();
  await closeLevelRequests(userId);
  redirect(back(userId, { ok: "admin.level.saved" }));
}

const refundBack = (userId: string, r: RefundResult) =>
  back(
    userId,
    r === "done"
      ? { ok: "admin.refund.done" }
      : { error: r === "stripe" ? "admin.refund.errStripe" : r === "invalid" ? "admin.refund.errAmount" : "admin.refund.errNone" },
  );

/** „Odstąpienie (14 dni)”: kwota proporcjonalna za nieodbyte lekcje (wyliczenie w lib/refunds.ts). */
export async function withdrawalAction(userId: string, purchaseId: number, form: FormData) {
  await assertAdmin();
  if (form.get("confirm") !== "on") redirect(back(userId, { error: "admin.refund.errConfirm" }));
  redirect(refundBack(userId, await refundPurchase(userId, purchaseId, { kind: "withdrawal" })));
}

/** „Zwrot z mojej winy”: kwota od admina (zł, do grosza), lekcje zabrać albo zostawić jako rekompensatę. */
export async function faultRefundAction(userId: string, purchaseId: number, form: FormData) {
  await assertAdmin();
  if (form.get("confirm") !== "on") redirect(back(userId, { error: "admin.refund.errConfirm" }));
  const raw = String(form.get("amount") ?? "").replace(",", ".").trim();
  const amount = /^\d+(\.\d{1,2})?$/.test(raw) ? Math.round(Number(raw) * 100) : NaN;
  const takeLessons = form.get("lessons") === "take";
  redirect(refundBack(userId, await refundPurchase(userId, purchaseId, { kind: "fault", amount, takeLessons })));
}
