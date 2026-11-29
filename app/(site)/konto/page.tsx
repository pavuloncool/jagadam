import { env } from "cloudflare:workers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { formatDate } from "@/lib/format";
import { getContinuationBase, picksLeft } from "@/lib/purchases";
import { getPodcasts, getT } from "@/lib/sanity";
import { getSession } from "@/lib/session";
import PodcastCard from "../_components/PodcastCard";

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/logowanie");
  const { ok, error } = await searchParams;

  const [ents, balance, hasCustomer, picks, base] = await Promise.all([
    env.DB.prepare("SELECT podcast_id, source FROM entitlements WHERE user_id = ? ORDER BY created_at")
      .bind(session.user.id)
      .all<{ podcast_id: string; source: string }>(),
    env.DB.prepare("SELECT lessons_total, lessons_used FROM lesson_balance WHERE user_id = ?")
      .bind(session.user.id)
      .first<{ lessons_total: number; lessons_used: number }>(),
    env.DB.prepare("SELECT stripeCustomerId FROM users WHERE id = ?")
      .bind(session.user.id)
      .first<{ stripeCustomerId: string | null }>(),
    picksLeft(session.user.id),
    getContinuationBase(session.user.id),
  ]);
  const results = ents.results;
  const [t, podcasts] = await Promise.all([getT(), getPodcasts(results.map((r) => r.podcast_id))]);
  const byId = new Map(podcasts.map((p) => [p._id, p]));
  const total = balance?.lessons_total ?? 0;
  const left = total - (balance?.lessons_used ?? 0);

  return (
    <main>
      <h1>{t("account.title")}</h1>
      <p>{t("account.hello", { name: session.user.name })}</p>
      <p>
        <Link href="/konto/polec">{t("account.refer")}</Link>
      </p>

      {total > 0 && (
        <section id="lekcje">
          <h2>{t("account.lessonsTitle")}</h2>
          <p>{t("account.lessons", { left, total })}</p>
          {ok && <p className="notice">{t(ok)}</p>}
          {error && (
            <p className="error" role="alert">
              {t(error)}
            </p>
          )}
          {left > 0 && (
            <form method="post" action="/api/lessons/request" className="form">
              <label>
                {t("account.request.label")}
                <textarea name="message" rows={3} maxLength={1000} />
              </label>
              <button type="submit">{t("account.request.submit")}</button>
            </form>
          )}
          <p className="muted">{t("account.lessonsHint")}</p>
        </section>
      )}

      {picks > 0 && (
        <p className="notice">
          {t("account.picksLeft", { n: picks })} <Link href="/podcasty">{t("account.browse")}</Link>
        </p>
      )}
      {base && (
        <p className="notice">
          {t("account.continuationUntil", { date: formatDate(base.expiresAt) })}{" "}
          <Link href="/zakup/package_continuation">{t("account.continuationCta")}</Link>
        </p>
      )}

      <h2>{t("account.podcasts")}</h2>
      {results.length === 0 && <p className="muted">{t("account.empty")}</p>}
      {results.map((r) => {
        const p = byId.get(r.podcast_id);
        if (!p) return null;
        return (
          <PodcastCard key={p._id} podcast={p} t={t} badge={r.source === "demo" ? t("account.demoBadge") : undefined} />
        );
      })}
      <p>
        <Link href="/podcasty">{t("account.browse")}</Link>
      </p>

      {hasCustomer?.stripeCustomerId && (
        <form method="post" action="/api/billing-portal">
          <button type="submit">{t("account.billing")}</button>
        </form>
      )}
    </main>
  );
}
