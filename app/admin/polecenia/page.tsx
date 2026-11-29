import { env } from "cloudflare:workers";
import Link from "next/link";
import { formatDate } from "@/lib/format";
import { REFERRAL_WINDOW_DAYS, rewardStatus } from "@/lib/referrals";
import { formatPLN } from "@/lib/stripe";
import { getT } from "@/lib/sanity";

type Row = {
  amb_id: string;
  amb_name: string;
  amb_email: string;
  ref_id: string;
  ref_name: string;
  ref_email: string;
  referred_at: number;
  paid_sum: number;
  paid_count: number;
  code: string | null;
  expires_at: number | null;
  redeemed_at: number | null;
  revoked_at: number | null;
  reward_at: number | null;
  p_product: string | null;
  p_amount: number | null;
  p_status: string | null;
  p_at: number | null;
};

/** Polecenia: ambasador → polecony → płatność → wydany kod → status. */
export default async function AdminReferrals() {
  const t = await getT();
  const { results } = await env.DB.prepare(
    `SELECT a.id AS amb_id, a.name AS amb_name, a.email AS amb_email,
            u.id AS ref_id, u.name AS ref_name, u.email AS ref_email, unixepoch(u.referredAt) AS referred_at,
            (SELECT COALESCE(SUM(p.amount_pln), 0) FROM purchases p WHERE p.user_id = u.id AND p.status = 'paid'
               AND p.created_at >= unixepoch(u.referredAt) AND p.created_at <= unixepoch(u.referredAt) + ?1) AS paid_sum,
            (SELECT COUNT(*) FROM purchases p WHERE p.user_id = u.id AND p.status = 'paid'
               AND p.created_at >= unixepoch(u.referredAt) AND p.created_at <= unixepoch(u.referredAt) + ?1) AS paid_count,
            r.code, r.expires_at, r.redeemed_at, r.revoked_at, r.created_at AS reward_at,
            p.product_type AS p_product, p.amount_pln AS p_amount, p.status AS p_status, p.created_at AS p_at
     FROM users u
     JOIN users a ON a.id = u.referredByUserId
     LEFT JOIN referral_rewards r ON r.referee_id = u.id
     LEFT JOIN purchases p ON p.id = r.purchase_id
     ORDER BY u.referredAt DESC`,
  )
    .bind(REFERRAL_WINDOW_DAYS * 86400)
    .all<Row>();

  const now = Date.now() / 1000;
  const status = (r: Row) => {
    if (r.code && r.expires_at) return t(`admin.referrals.status.${rewardStatus({ ...r, expires_at: r.expires_at })}`);
    const until = r.referred_at + REFERRAL_WINDOW_DAYS * 86400;
    return until > now
      ? t("admin.referrals.status.waiting", { date: formatDate(until) })
      : t("admin.referrals.status.windowClosed");
  };

  return (
    <>
      <h1>{t("admin.referrals.title")}</h1>
      <p className="muted">{t("admin.referrals.intro")}</p>
      {results.length === 0 && <p className="muted">{t("admin.referrals.empty")}</p>}
      {results.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>{t("admin.referrals.colAmbassador")}</th>
              <th>{t("admin.referrals.colReferee")}</th>
              <th>{t("admin.referrals.colPayment")}</th>
              <th>{t("admin.referrals.colCode")}</th>
              <th>{t("admin.referrals.colStatus")}</th>
            </tr>
          </thead>
          <tbody>
            {results.map((r) => (
              <tr key={r.ref_id}>
                <td>
                  <Link href={`/admin/uzytkownicy/${r.amb_id}`}>{r.amb_name}</Link>
                  <br />
                  <small className="muted">{r.amb_email}</small>
                </td>
                <td>
                  <Link href={`/admin/uzytkownicy/${r.ref_id}`}>{r.ref_name}</Link>
                  <br />
                  <small className="muted">
                    {r.ref_email} · {t("admin.referrals.referredAt", { date: formatDate(r.referred_at) })}
                  </small>
                </td>
                <td>
                  {r.p_product ? (
                    <>
                      {t(`admin.product.${r.p_product}`)} · {formatPLN(r.p_amount ?? 0)}
                      <br />
                      <small className="muted">
                        {formatDate(r.p_at ?? 0)}
                        {r.p_status === "refunded" && ` · ${t("admin.referrals.refunded")}`}
                      </small>
                    </>
                  ) : (
                    t("admin.referrals.paidInWindow", { n: r.paid_count, sum: formatPLN(r.paid_sum) })
                  )}
                </td>
                <td>{r.code ?? "—"}</td>
                <td>
                  {status(r)}
                  {r.redeemed_at && (
                    <>
                      <br />
                      <small className="muted">{formatDate(r.redeemed_at)}</small>
                    </>
                  )}
                  {r.revoked_at && (
                    <>
                      <br />
                      <small className="muted">{formatDate(r.revoked_at)}</small>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
