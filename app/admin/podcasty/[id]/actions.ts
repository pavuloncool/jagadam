"use server";

import { env } from "cloudflare:workers";
import { redirect } from "next/navigation";
import { assertAdmin } from "@/lib/admin";
import { validateExercise } from "@/lib/exercises";
import { readiness } from "@/lib/sale";
import { getPodcast } from "@/lib/sanity";

const back = (podcastId: string, params?: Record<string, string>) =>
  `/admin/podcasty/${encodeURIComponent(podcastId)}${params ? `?${new URLSearchParams(params)}` : ""}`;

export async function createExercise(podcastId: string, form: FormData) {
  await assertAdmin();
  const v = validateExercise(form);
  if ("error" in v) redirect(back(podcastId, { error: v.error }));
  const { type, prompt, options, answer, explanation } = v.data;
  await env.DB.prepare(
    `INSERT INTO exercises (podcast_id, "order", type, prompt, options, answer, explanation)
     VALUES (?, (SELECT COALESCE(MAX("order"), 0) + 1 FROM exercises WHERE podcast_id = ?), ?, ?, ?, ?, ?)`,
  )
    .bind(podcastId, podcastId, type, prompt, options.length ? JSON.stringify(options) : null, answer, explanation)
    .run();
  redirect(back(podcastId, { ok: "admin.ex.saved" }));
}

export async function updateExercise(podcastId: string, id: number, form: FormData) {
  await assertAdmin();
  const v = validateExercise(form);
  if ("error" in v) redirect(back(podcastId, { error: v.error, edit: String(id) }));
  const { type, prompt, options, answer, explanation } = v.data;
  await env.DB.prepare(
    `UPDATE exercises SET type = ?, prompt = ?, options = ?, answer = ?, explanation = ?, updated_at = unixepoch()
     WHERE id = ? AND podcast_id = ?`,
  )
    .bind(type, prompt, options.length ? JSON.stringify(options) : null, answer, explanation, id, podcastId)
    .run();
  redirect(back(podcastId, { ok: "admin.ex.saved" }));
}

export async function deleteExercise(podcastId: string, id: number) {
  await assertAdmin();
  await env.DB.prepare("DELETE FROM exercises WHERE id = ? AND podcast_id = ?").bind(id, podcastId).run();
  redirect(back(podcastId, { ok: "admin.ex.deleted" }));
}

/** Zamienia miejscami ćwiczenie z sąsiadem (góra/dół) i numeruje kolejność od nowa 1..n. */
export async function moveExercise(podcastId: string, id: number, direction: "up" | "down") {
  await assertAdmin();
  const { results } = await env.DB.prepare(
    `SELECT id FROM exercises WHERE podcast_id = ? ORDER BY "order", id`,
  )
    .bind(podcastId)
    .all<{ id: number }>();
  const ids = results.map((r) => r.id);
  const i = ids.indexOf(id);
  const j = direction === "up" ? i - 1 : i + 1;
  if (i >= 0 && j >= 0 && j < ids.length) {
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await env.DB.batch(
      ids.map((exId, n) =>
        env.DB.prepare(`UPDATE exercises SET "order" = ? WHERE id = ?`).bind(n + 1, exId),
      ),
    );
  }
  redirect(back(podcastId));
}

/** Wystawia podcast do sprzedaży. Tylko płatny podcast z biblioteki z nagraniem i co najmniej jednym ćwiczeniem. */
export async function listPodcast(podcastId: string) {
  await assertAdmin();
  const podcast = await getPodcast(podcastId, { fresh: true });
  if (!podcast || podcast.isDemo || podcast.isPrivate || !(await readiness(podcast)).ready) {
    redirect(back(podcastId, { error: "admin.sale.errNotReady" }));
  }
  await env.DB.prepare("INSERT OR IGNORE INTO podcast_sale (podcast_id) VALUES (?)").bind(podcastId).run();
  redirect(back(podcastId, { ok: "admin.sale.okListed" }));
}

/** Wycofuje podcast ze sprzedaży. Kto już go ma, słucha dalej. */
export async function unlistPodcast(podcastId: string) {
  await assertAdmin();
  await env.DB.prepare("DELETE FROM podcast_sale WHERE podcast_id = ?").bind(podcastId).run();
  redirect(back(podcastId, { ok: "admin.sale.okUnlisted" }));
}
