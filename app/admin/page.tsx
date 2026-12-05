import { env } from "cloudflare:workers";
import Link from "next/link";
import { OPEN_LESSON_SQL } from "@/lib/lessonStatus";
import { LEVELS } from "@/lib/level";
import { getOnSaleIds, isSellable } from "@/lib/sale";
import { getAllPodcasts, getT } from "@/lib/sanity";

export default async function AdminHome() {
  const t = await getT();
  const stats = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM users) AS users,
            (SELECT COUNT(*) FROM exercises) AS exercises,
            (SELECT COUNT(*) FROM purchases WHERE status = 'paid') AS purchases,
            (SELECT COUNT(*) FROM leads WHERE status = 'new' AND kind = 'offer') AS new_leads,
            (SELECT COUNT(*) FROM leads WHERE status = 'new' AND kind = 'level') AS level_requests,
            (SELECT COUNT(*) FROM claims WHERE status = 'open') AS open_claims,
            (SELECT COUNT(*) FROM lesson_requests WHERE status = 'tutor_cancelled') AS tutor_cancelled`,
  ).first<{ users: number; exercises: number; purchases: number; new_leads: number; level_requests: number; open_claims: number; tutor_cancelled: number }>();
  // Kto ma lekcje do umówienia (saldo minus umówione). Umówione lekcje są w Kalendarzu (audyt UI 5.1).
  const [toBook, levelRows, podcasts, onSale] = await Promise.all([
    env.DB.prepare(
      `SELECT * FROM (
         SELECT u.id, u.name, u.email, b.updated_at,
                b.lessons_total - b.lessons_used
                  - (SELECT COUNT(*) FROM lesson_requests r WHERE r.user_id = b.user_id AND r.${OPEN_LESSON_SQL}) AS left_n
         FROM lesson_balance b JOIN users u ON u.id = b.user_id)
       WHERE left_n > 0 ORDER BY updated_at DESC`,
    ).all<{ id: string; name: string; email: string; left_n: number }>(),
    // Zapotrzebowanie na podcasty: kursanci wg poziomu (pakiet 8 potrzebuje 8 nieposiadanych podcastów z poziomu).
    env.DB.prepare(
      `SELECT u.level, COUNT(*) AS students FROM users u
       WHERE u.level IS NOT NULL AND u.role != 'admin' GROUP BY u.level`,
    ).all<{ level: string; students: number }>(),
    getAllPodcasts(),
    getOnSaleIds(),
  ]);
  const byLevel = new Map(levelRows.results.map((r) => [r.level, r]));

  return (
    <>
      <h1>{t("admin.home.title")}</h1>
      {(stats?.open_claims ?? 0) > 0 && (
        <p className="notice">
          <Link href="/admin/zgloszenia">{t("admin.home.openClaims", { n: stats?.open_claims ?? 0 })}</Link>
        </p>
      )}
      {(stats?.tutor_cancelled ?? 0) > 0 && (
        <p className="muted">
          <Link href="/admin/kalendarz">{t("admin.home.tutorCancelled", { n: stats?.tutor_cancelled ?? 0 })}</Link>
        </p>
      )}
      {(stats?.level_requests ?? 0) > 0 && (
        <p className="notice">
          <Link href="/admin/zapytania">{t("admin.home.levelRequests", { n: stats?.level_requests ?? 0 })}</Link>
        </p>
      )}
      {(stats?.new_leads ?? 0) > 0 && (
        <p className="notice">
          <Link href="/admin/zapytania">{t("admin.home.newLeads", { n: stats?.new_leads ?? 0 })}</Link>
        </p>
      )}
      <ul>
        <li>
          <Link href="/admin/podcasty">{t("admin.nav.podcasts")}</Link> · {t("admin.home.exercises", { n: stats?.exercises ?? 0 })}
        </li>
        <li>
          <Link href="/admin/uzytkownicy">{t("admin.nav.users")}</Link> · {t("admin.home.users", { n: stats?.users ?? 0 })}
        </li>
        <li>{t("admin.home.purchases", { n: stats?.purchases ?? 0 })}</li>
      </ul>

      <h2>{t("admin.home.toBookTitle")}</h2>
      {toBook.results.length === 0 && <p className="muted">{t("admin.home.toBookEmpty")}</p>}
      <ul>
        {toBook.results.map((u) => (
          <li key={u.id}>
            <Link href={`/admin/uzytkownicy/${u.id}`}>{u.name}</Link> ({u.email}) · {t("admin.home.toBookLeft", { n: u.left_n })}
          </li>
        ))}
      </ul>

      <h2>{t("admin.home.levelsTitle")}</h2>
      <ul>
        {LEVELS.map((l) => (
          <li key={l}>
            {t("admin.home.levelsRow", {
              level: l,
              listed: podcasts.filter((p) => p.level === l && isSellable(p, onSale)).length,
              students: byLevel.get(l)?.students ?? 0,
            })}
          </li>
        ))}
      </ul>
      <p className="muted">{t("admin.home.levelsHint")}</p>

    </>
  );
}
