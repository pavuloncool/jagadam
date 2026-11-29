import { env } from "cloudflare:workers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { formatDate } from "@/lib/format";
import { formatMeeting, getLessonState } from "@/lib/lessons";
import { messageKey, VERIFY_LINK_ERROR } from "@/lib/messages";
import { getPendingOffer, listUserOffers } from "@/lib/offers";
import { getContinuationBase, picksLeft } from "@/lib/purchases";
import { getPodcasts, getT, pick } from "@/lib/sanity";
import { getSession } from "@/lib/session";
import PodcastCard from "../_components/PodcastCard";

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/logowanie");
  const params = await searchParams;
  const ok = messageKey(params.ok, ["account."]);
  const error = messageKey(params.error, ["account."], VERIFY_LINK_ERROR);
  // Komunikaty prośby o termin pokazujemy przy lekcjach, resztę na górze strony.
  const isLessonMsg = (k?: string) => !!k?.startsWith("account.request.");

  const [ents, lessons, hasCustomer, picks, base, offers, pending] = await Promise.all([
    env.DB.prepare("SELECT podcast_id, source FROM entitlements WHERE user_id = ? ORDER BY created_at")
      .bind(session.user.id)
      .all<{ podcast_id: string; source: string }>(),
    getLessonState(session.user.id),
    env.DB.prepare("SELECT stripeCustomerId FROM users WHERE id = ?")
      .bind(session.user.id)
      .first<{ stripeCustomerId: string | null }>(),
    picksLeft(session.user.id),
    getContinuationBase(session.user.id),
    listUserOffers(session.user.id),
    getPendingOffer(session.user.id, session.user.email),
  ]);
  const results = ents.results;
  const [t, podcasts] = await Promise.all([getT(), getPodcasts([...new Set([...results.map((r) => r.podcast_id), ...offers.flatMap((o) => o.ready)])])]);
  const byId = new Map(podcasts.map((p) => [p._id, p]));
  const { total, left } = lessons;
  const custom = new Set(offers.flatMap((o) => o.ready));
  const notice = (key: string | undefined, cls: "notice" | "error") =>
    key && (
      <p className={cls} role={cls === "error" ? "alert" : undefined}>
        {t(key)}
      </p>
    );

  return (
    <main>
      <h1>{t("account.title")}</h1>
      <p>{t("account.hello", { name: session.user.name })}</p>
      <p>
        <Link href="/konto/polec">{t("account.refer")}</Link>
      </p>
      {!isLessonMsg(ok) && notice(ok, "notice")}
      {!isLessonMsg(error) && notice(error, "error")}

      {pending && (
        <p className="notice">
          {t("account.offers.pending")} <Link href={`/oferta/${pending.token}`}>{t("account.offers.pendingCta")}</Link>
        </p>
      )}

      {offers.length > 0 && (
        <section id="zamowienia">
          <h2>{t("account.offers.title")}</h2>
          {offers.map((o) => (
            <article key={o.id} className="card">
              <p className="muted">{t("account.offers.paidAt", { date: formatDate(o.paid_at ?? o.created_at) })}</p>
              {o.lessons > 0 && <p>{t("account.offers.lessons", { n: o.lessons })}</p>}
              {o.custom_podcasts > 0 && (
                <>
                  <p>{t("account.offers.ready", { n: o.ready.length, total: o.custom_podcasts })}</p>
                  {o.ready.length > 0 && (
                    <ul>
                      {o.ready.map((id) => (
                        <li key={id}>
                          <Link href={`/podcast/${encodeURIComponent(id)}`}>{pick(byId.get(id)?.title) ?? id}</Link>
                        </li>
                      ))}
                    </ul>
                  )}
                  {o.ready.length < o.custom_podcasts && <p className="muted">{t("account.offers.readyHint")}</p>}
                </>
              )}
            </article>
          ))}
        </section>
      )}

      {total > 0 && (
        <section id="lekcje">
          <h2>{t("account.lessonsTitle")}</h2>
          <p>{t("account.lessons", { left, total })}</p>
          {isLessonMsg(ok) && notice(ok, "notice")}
          {isLessonMsg(error) && notice(error, "error")}
          {lessons.scheduled.length > 0 && (
            <>
              <h3>{t("account.lessons.scheduledTitle")}</h3>
              <ul>
                {lessons.scheduled.map((r) => (
                  <li key={r.id}>
                    {t("account.lessons.meeting1", { date: formatMeeting(r.meeting1_at ?? "") })}
                    {" · "}
                    {r.meeting2_at
                      ? t("account.lessons.meeting2", { date: formatMeeting(r.meeting2_at) })
                      : t("account.lessons.meeting2Missing")}
                  </li>
                ))}
              </ul>
            </>
          )}
          {lessons.pending.length > 0 && (
            <p className="notice">
              {t("account.lessons.pending", { date: formatDate(lessons.pending[lessons.pending.length - 1].created_at) })}
            </p>
          )}
          {lessons.free > 0 && lessons.scheduled.length + lessons.pending.length > 0 && (
            <p>{t("account.lessons.free", { n: lessons.free })}</p>
          )}
          {lessons.free > 0 && (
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
          {t("account.picksLeft", { n: picks })} <Link href="/podcasty#dokup">{t("account.picksCta")}</Link>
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
          <PodcastCard key={p._id} podcast={p} t={t} badge={
              r.source === "demo" ? t("account.demoBadge") : custom.has(r.podcast_id) ? t("account.customBadge") : undefined
            } />
        );
      })}
      <p>
        <Link href="/podcasty#dokup">{t("account.browse")}</Link>
      </p>

      {hasCustomer?.stripeCustomerId && (
        <form method="post" action="/api/billing-portal">
          <button type="submit">{t("account.billing")}</button>
        </form>
      )}
    </main>
  );
}
