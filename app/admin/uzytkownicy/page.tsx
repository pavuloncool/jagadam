import { env } from "cloudflare:workers";
import Link from "next/link";
import { getT } from "@/lib/sanity";

type Row = {
  id: string;
  name: string;
  email: string;
  emailVerified: number;
  role: string;
  createdAt: string;
  lastLoginAt: string | null;
  lessons_total: number | null;
  lessons_used: number | null;
  podcasts: number;
};

const day = (v: string | null) => (v ? String(v).slice(0, 10) : "—");

export default async function AdminUsers() {
  const t = await getT();
  const { results } = await env.DB.prepare(
    `SELECT u.id, u.name, u.email, u.emailVerified, u.role, u.createdAt, u.lastLoginAt,
            b.lessons_total, b.lessons_used,
            (SELECT COUNT(*) FROM entitlements e WHERE e.user_id = u.id AND e.source != 'demo') AS podcasts
     FROM users u LEFT JOIN lesson_balance b ON b.user_id = u.id
     ORDER BY u.createdAt DESC`,
  ).all<Row>();

  return (
    <>
      <h1>{t("admin.users.title")}</h1>
      <table>
        <thead>
          <tr>
            <th>{t("admin.users.colUser")}</th>
            <th>{t("admin.users.colVerified")}</th>
            <th>{t("admin.users.colLessons")}</th>
            <th>{t("admin.users.colPodcasts")}</th>
            <th>{t("admin.users.colCreated")}</th>
            <th>{t("admin.users.colLastLogin")}</th>
          </tr>
        </thead>
        <tbody>
          {results.map((u) => (
            <tr key={u.id}>
              <td>
                <Link href={`/admin/uzytkownicy/${u.id}`}>{u.name}</Link>
                <br />
                <small className="muted">
                  {u.email}
                  {u.role === "admin" && ` · ${t("admin.users.admin")}`}
                </small>
              </td>
              <td>{u.emailVerified ? t("admin.yes") : t("admin.no")}</td>
              <td>
                {t("admin.users.lessonsLeft", {
                  left: (u.lessons_total ?? 0) - (u.lessons_used ?? 0),
                  total: u.lessons_total ?? 0,
                })}
              </td>
              <td>{u.podcasts}</td>
              <td>{day(u.createdAt)}</td>
              <td>{day(u.lastLoginAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
