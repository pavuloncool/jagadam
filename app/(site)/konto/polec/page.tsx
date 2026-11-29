import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { formatDate } from "@/lib/format";
import { ensureReferralCode, rewardStatus } from "@/lib/referrals";
import { getT } from "@/lib/sanity";
import { getSession } from "@/lib/session";
import ShareLink from "./ShareLink";

/** Zakładka konta „Poleć”: link polecający, kody nagród i ich realizacja. */
export default async function ReferPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/logowanie?next=%2Fkonto%2Fpolec");
  const { ok, error } = await searchParams;

  const [t, code, rewards, h] = await Promise.all([
    getT(),
    ensureReferralCode(session.user.id),
    env.DB.prepare(
      `SELECT r.code, r.expires_at, r.redeemed_at, r.revoked_at, u.name AS referee
       FROM referral_rewards r JOIN users u ON u.id = r.referee_id
       WHERE r.ambassador_id = ? ORDER BY r.created_at DESC`,
    )
      .bind(session.user.id)
      .all<{ code: string; expires_at: number; redeemed_at: number | null; revoked_at: number | null; referee: string }>(),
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
      {ok && <p className="notice">{t(ok)}</p>}
      {error && (
        <p className="error" role="alert">
          {t(error)}
        </p>
      )}
      {rewards.results.length === 0 && <p className="muted">{t("refer.noRewards")}</p>}
      {rewards.results.map((r) => {
        const status = rewardStatus(r);
        return (
          <article key={r.code} className="card">
            <p>
              <strong>{r.code}</strong> · {t("refer.from", { name: r.referee })}
            </p>
            <p className="muted">
              {t(`refer.status.${status}`)}
              {status === "active" && ` · ${t("refer.validUntil", { date: formatDate(r.expires_at) })}`}
            </p>
            {status === "active" && (
              <form method="post" action="/api/referral/redeem">
                <input type="hidden" name="code" value={r.code} />
                <button type="submit">{t("refer.redeem")}</button>
              </form>
            )}
          </article>
        );
      })}

      <form method="post" action="/api/referral/redeem" className="form">
        <label>
          {t("refer.codeLabel")}
          <input name="code" required autoComplete="off" />
        </label>
        <button type="submit">{t("refer.redeem")}</button>
      </form>
    </main>
  );
}
