import { env } from "cloudflare:workers";
import Link from "next/link";
import { formatDate } from "@/lib/format";
import { formatMeeting } from "@/lib/lessons";
import { getT } from "@/lib/sanity";

export default async function AdminHome() {
  const t = await getT();
  const stats = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM users) AS users,
            (SELECT COUNT(*) FROM exercises) AS exercises,
            (SELECT COUNT(*) FROM purchases WHERE status = 'paid') AS purchases,
            (SELECT COUNT(*) FROM leads WHERE status = 'new') AS new_leads`,
  ).first<{ users: number; exercises: number; purchases: number; new_leads: number }>();
  // Kto ma lekcje do umówienia i kto ostatnio o termin prosił.
  // Lekcje bez terminu (saldo minus umówione), prośby czekające na termin i najbliższe umówione.
  const [toBook, requests, scheduled] = await Promise.all([
    env.DB.prepare(
      `SELECT * FROM (
         SELECT u.id, u.name, u.email, b.updated_at,
                b.lessons_total - b.lessons_used
                  - (SELECT COUNT(*) FROM lesson_requests r WHERE r.user_id = b.user_id AND r.status = 'scheduled') AS left_n
         FROM lesson_balance b JOIN users u ON u.id = b.user_id)
       WHERE left_n > 0 ORDER BY updated_at DESC`,
    ).all<{ id: string; name: string; email: string; left_n: number }>(),
    env.DB.prepare(
      `SELECT r.id, r.created_at, r.message, u.id AS user_id, u.name FROM lesson_requests r JOIN users u ON u.id = r.user_id
       WHERE r.status = 'new' ORDER BY r.created_at DESC LIMIT 50`,
    ).all<{ id: number; created_at: number; message: string | null; user_id: string; name: string }>(),
    env.DB.prepare(
      `SELECT r.id, r.meeting1_at, r.meeting2_at, u.id AS user_id, u.name FROM lesson_requests r JOIN users u ON u.id = r.user_id
       WHERE r.status = 'scheduled' ORDER BY r.meeting1_at LIMIT 50`,
    ).all<{ id: number; meeting1_at: string; meeting2_at: string | null; user_id: string; name: string }>(),
  ]);

  return (
    <>
      <h1>{t("admin.home.title")}</h1>
      {requests.results.length > 0 && (
        <section className="notice">
          <h2>{t("admin.home.requestsTitle")}</h2>
          <ul>
            {requests.results.map((r) => (
              <li key={r.id}>
                {formatDate(r.created_at)} · <Link href={`/admin/uzytkownicy/${r.user_id}#lekcje`}>{r.name}</Link>: {r.message ?? "—"}
              </li>
            ))}
          </ul>
        </section>
      )}
      {scheduled.results.length > 0 && (
        <section>
          <h2>{t("admin.home.scheduledTitle")}</h2>
          <ul>
            {scheduled.results.map((r) => (
              <li key={r.id}>
                {formatMeeting(r.meeting1_at)} (50 min)
                {r.meeting2_at ? ` · ${formatMeeting(r.meeting2_at)} (30 min)` : ` · ${t("admin.schedule.meeting2Missing")}`} ·{" "}
                <Link href={`/admin/uzytkownicy/${r.user_id}#lekcje`}>{r.name}</Link>
              </li>
            ))}
          </ul>
        </section>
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


      <p className="muted">{t("admin.home.studioHint")}</p>
    </>
  );
}
