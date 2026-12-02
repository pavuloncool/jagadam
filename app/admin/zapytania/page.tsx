import { env } from "cloudflare:workers";
import Link from "next/link";
import { formatDate } from "@/lib/format";
import type { Lead } from "@/lib/offers";
import { getT } from "@/lib/sanity";
import { formatPLN } from "@/lib/stripe";

/**
 * Zapytania z formularza „Podcasty i lekcje specjalnie dla Ciebie” (Flow 5) i zgłoszenia „ustalmy mój poziom”
 * z „Moje konto” (`kind = 'level'`; obsługa w karcie kursanta).
 */
export default async function AdminLeads() {
  const t = await getT();
  const { results } = await env.DB.prepare(
    `SELECT l.*, (SELECT o.amount_pln FROM offers o WHERE o.lead_id = l.id ORDER BY o.created_at DESC, o.id DESC LIMIT 1) AS last_amount
     FROM leads l ORDER BY l.created_at DESC LIMIT 200`,
  ).all<Lead & { last_amount: number | null }>();

  return (
    <>
      <h1>{t("admin.leads.title")}</h1>
      {results.length === 0 && <p className="muted">{t("admin.leads.empty")}</p>}
      {results.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>{t("admin.leads.colDate")}</th>
              <th>{t("admin.leads.colWho")}</th>
              <th>{t("admin.leads.colWhat")}</th>
              <th>{t("admin.leads.colStatus")}</th>
            </tr>
          </thead>
          <tbody>
            {results.map((l) => (
              <tr key={l.id}>
                <td>{formatDate(l.created_at)}</td>
                <td>
                  <Link href={l.kind === "level" && l.user_id ? `/admin/uzytkownicy/${l.user_id}#poziom` : `/admin/zapytania/${l.id}`}>
                    {l.name ?? l.email}
                  </Link>
                  <br />
                  <small className="muted">{l.email}</small>
                </td>
                {l.kind === "level" ? (
                  <td>
                    <strong>{t("admin.leads.kindLevel")}</strong>
                    {l.message && (
                      <>
                        <br />
                        <small className="muted">{l.message.length > 120 ? `${l.message.slice(0, 120)}…` : l.message}</small>
                      </>
                    )}
                  </td>
                ) : (
                <td>
                  {t("admin.leads.counts", { podcasts: l.podcasts_count ?? 0, lessons: l.lessons_count ?? 0 })}
                  {l.level && ` · ${t(`lead.level.${l.level}`)}`}
                  {l.industry && (
                    <>
                      <br />
                      <small className="muted">{l.industry}</small>
                    </>
                  )}
                </td>
                )}
                <td>
                  {t(`admin.leads.status.${l.status}`)}
                  {l.last_amount !== null && ` · ${formatPLN(l.last_amount)}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
