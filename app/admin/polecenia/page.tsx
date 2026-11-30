import { env } from "cloudflare:workers";
import Link from "next/link";
import { formatDate } from "@/lib/format";
import { messageKey } from "@/lib/messages";
import { creditStatus, REFEREE_SPENT_SQL, REFERRAL_WINDOW_DAYS, spendThreshold } from "@/lib/referrals";
import { formatPLN } from "@/lib/stripe";
import { getT } from "@/lib/sanity";
import { hold, release } from "./actions";

type Row = {
  amb_id: string;
  amb_name: string;
  amb_email: string;
  amb_ip: string | null;
  ref_id: string;
  ref_name: string;
  ref_email: string;
  ref_ip: string | null;
  referred_at: number;
  spent: number;
  status: string | null;
  code: string | null;
  amount: number | null;
  expires_at: number | null;
  redeemed_at: number | null;
  same_card: number;
};

/** Pierwsze słowo i ostatnie słowo imienia/nazwiska bez znaków diakrytycznych, małymi literami. */
function nameParts(name: string) {
  const words = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ł/gi, "l")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length > 1);
  return new Set(words);
}
const similarNames = (a: string, b: string) => {
  const pa = nameParts(a);
  return [...nameParts(b)].some((w) => pa.has(w));
};

/**
 * Polecenia: ambasador → polecony → wydane w 30 dniach → kod 100 zł → wykorzystany.
 * Sygnały polecenia samego siebie do ręcznej oceny: ta sama karta, ten sam IP przy rejestracji, podobne imię.
 */
export default async function AdminReferrals({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const ok = messageKey((await searchParams).ok, ["admin.referrals."]);
  const t = await getT();
  const { results } = await env.DB.prepare(
    `SELECT a.id AS amb_id, a.name AS amb_name, a.email AS amb_email, a.signupIp AS amb_ip,
            u.id AS ref_id, u.name AS ref_name, u.email AS ref_email, u.signupIp AS ref_ip,
            unixepoch(u.referredAt) AS referred_at,
            ${REFEREE_SPENT_SQL.replace("p.user_id = ?", "p.user_id = u.id")} AS spent,
            c.status, c.code, c.amount, c.expires_at, c.redeemed_at,
            EXISTS (SELECT 1 FROM purchases pa JOIN purchases pr ON pr.card_fingerprint = pa.card_fingerprint
                    WHERE pa.user_id = a.id AND pr.user_id = u.id AND pa.card_fingerprint IS NOT NULL) AS same_card
     FROM users u
     JOIN users a ON a.id = u.referredByUserId
     LEFT JOIN referral_credits c ON c.referee_id = u.id
     WHERE u.referredAt IS NOT NULL
     ORDER BY u.referredAt DESC`,
  ).all<Row>();
  const threshold = spendThreshold();

  return (
    <>
      <h1>{t("admin.referrals.title")}</h1>
      <p className="muted">{t("admin.referrals.intro", { threshold: formatPLN(threshold) })}</p>
      {ok && <p className="notice">{t(ok)}</p>}
      {results.length === 0 && <p className="muted">{t("admin.referrals.empty")}</p>}
      {results.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>{t("admin.referrals.colAmbassador")}</th>
              <th>{t("admin.referrals.colReferee")}</th>
              <th>{t("admin.referrals.colSpent")}</th>
              <th>{t("admin.referrals.colCode")}</th>
              <th>{t("admin.referrals.colStatus")}</th>
              <th>{t("admin.referrals.colSignals")}</th>
            </tr>
          </thead>
          <tbody>
            {results.map((r) => {
              const until = r.referred_at + REFERRAL_WINDOW_DAYS * 86400;
              const status = creditStatus(r);
              const signals = [
                r.same_card ? t("admin.referrals.signal.card") : null,
                r.amb_ip && r.amb_ip === r.ref_ip ? t("admin.referrals.signal.ip") : null,
                similarNames(r.amb_name, r.ref_name) ? t("admin.referrals.signal.name") : null,
              ].filter(Boolean);
              return (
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
                    {formatPLN(r.spent)}
                    {r.spent >= threshold && ` ✓`}
                    <br />
                    <small className="muted">{t("admin.referrals.windowUntil", { date: formatDate(until) })}</small>
                  </td>
                  <td>
                    {r.code ?? "—"}
                    {r.amount ? ` · ${formatPLN(r.amount)}` : ""}
                  </td>
                  <td>
                    {t(`admin.referrals.status.${status}`, { date: formatDate(until) })}
                    {r.redeemed_at && (
                      <>
                        <br />
                        <small className="muted">{formatDate(r.redeemed_at)}</small>
                      </>
                    )}
                    {status === "active" && r.expires_at && (
                      <>
                        <br />
                        <small className="muted">{t("admin.referrals.validUntil", { date: formatDate(r.expires_at) })}</small>
                      </>
                    )}
                  </td>
                  <td>
                    {signals.length ? signals.join(", ") : "—"}
                    {status === "waiting" && (
                      <form action={hold.bind(null, r.ref_id)}>
                        <button type="submit">{t("admin.referrals.hold")}</button>
                      </form>
                    )}
                    {status === "held" && (
                      <form action={release.bind(null, r.ref_id)}>
                        <button type="submit">{t("admin.referrals.release")}</button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}
