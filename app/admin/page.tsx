import { env } from "cloudflare:workers";
import Link from "next/link";
import { getT } from "@/lib/sanity";

export default async function AdminHome() {
  const t = await getT();
  const stats = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM users) AS users,
            (SELECT COUNT(*) FROM exercises) AS exercises,
            (SELECT COUNT(*) FROM purchases WHERE status = 'paid') AS purchases`,
  ).first<{ users: number; exercises: number; purchases: number }>();

  return (
    <>
      <h1>{t("admin.home.title")}</h1>
      <ul>
        <li>
          <Link href="/admin/podcasty">{t("admin.nav.podcasts")}</Link> · {t("admin.home.exercises", { n: stats?.exercises ?? 0 })}
        </li>
        <li>
          <Link href="/admin/uzytkownicy">{t("admin.nav.users")}</Link> · {t("admin.home.users", { n: stats?.users ?? 0 })}
        </li>
        <li>{t("admin.home.purchases", { n: stats?.purchases ?? 0 })}</li>
      </ul>
      <p className="muted">{t("admin.home.studioHint")}</p>
    </>
  );
}
