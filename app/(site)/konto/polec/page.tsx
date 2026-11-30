import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { formatDate } from "@/lib/format";
import { creditStatus, ensureReferralCode } from "@/lib/referrals";
import { getT } from "@/lib/sanity";
import { getSession } from "@/lib/session";
import { formatPLN } from "@/lib/stripe";
import ShareLink from "./ShareLink";

/** Zakładka konta „Poleć”: link polecający i kody 100 zł za polecenia (używane przy zakupie). */
export default async function ReferPage() {
  const session = await getSession();
  if (!session) redirect("/logowanie?next=%2Fkonto%2Fpolec");

  const [t, code, credits, h] = await Promise.all([
    getT(),
    ensureReferralCode(session.user.id),
    env.DB.prepare(
      `SELECT c.id, c.code, c.amount, c.status, c.expires_at, c.redeemed_at, u.name AS referee
       FROM referral_credits c JOIN users u ON u.id = c.referee_id
       WHERE c.ambassador_id = ? AND c.status = 'issued' ORDER BY c.created_at DESC`,
    )
      .bind(session.user.id)
      .all<{
        id: number;
        code: string;
        amount: number;
        status: string;
        expires_at: number;
        redeemed_at: number | null;
        referee: string;
      }>(),
    headers(),
  ]);
  // Link z bieżącego adresu (workers.dev, localhost, a po podpięciu domeny jagadam.online).
  const host = h.get("host") ?? new URL(env.BETTER_AUTH_URL).host;
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const url = `${proto}://${host}/?kod=${encodeURIComponent(code)}`;

  return (
    <main>
      <p>
        <Link href="/konto">{t("refer.back")}</Link>
      </p>
      <h1>{t("refer.title")}</h1>
      <p>{t("refer.intro")}</p>
      <ShareLink
        url={url}
        labels={{
          share: t("refer.share"),
          copy: t("refer.copy"),
          copied: t("refer.copied"),
          shareText: t("refer.shareText"),
        }}
      />
      <p className="muted">{t("refer.rules")}</p>

      <h2>{t("refer.rewardsTitle")}</h2>
      {credits.results.length === 0 && <p className="muted">{t("refer.noRewards")}</p>}
      {credits.results.map((c) => {
        const status = creditStatus(c);
        return (
          <article key={c.id} className="card">
            <p>
              <strong>{c.code}</strong> · {formatPLN(c.amount)} · {t("refer.from", { name: c.referee })}
            </p>
            <p className="muted">
              {t(`refer.status.${status}`)}
              {status === "active" && ` · ${t("refer.validUntil", { date: formatDate(c.expires_at) })}`}
              {status === "redeemed" && c.redeemed_at && ` · ${formatDate(c.redeemed_at)}`}
            </p>
          </article>
        );
      })}
      <p className="muted">{t("refer.howToUse")}</p>
    </main>
  );
}
