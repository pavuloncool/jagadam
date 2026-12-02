import { env } from "cloudflare:workers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { formatDate } from "@/lib/format";
import { formatMeeting, getLessonState } from "@/lib/lessons";
import { messageKey, VERIFY_LINK_ERROR } from "@/lib/messages";
import { getPendingOffer, listUserOffers } from "@/lib/offers";
import { getUserLevel, LEVELS } from "@/lib/level";
import { getOpenLevelRequest } from "@/lib/levelRequests";
import { CANCEL_NOTICE_SEC } from "@/lib/calendar";
import { formatDateTime } from "@/lib/format";
import { getPodcastNumbers } from "@/lib/podcastNumber";
import { podcastLabels } from "@/lib/ownedPodcasts";
import { withdrawLinks } from "@/lib/refunds";
import { getCurrentLegal, getPodcasts, getT, pick } from "@/lib/sanity";
import { getSession } from "@/lib/session";
import PodcastCard from "../_components/PodcastCard";
import PhoneInput from "./PhoneInput";
import ConfirmBox from "@/app/_components/ConfirmBox";

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string; anuluj?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/logowanie");
  const params = await searchParams;
  const ok = messageKey(params.ok, ["account."]);
  const error = messageKey(params.error, ["account."], VERIFY_LINK_ERROR);
  // Komunikaty prośby o termin pokazujemy przy lekcjach, resztę na górze strony.
  const isLessonMsg = (k?: string) => !!k?.startsWith("account.request.") || !!k?.startsWith("account.booking.");
  const isLevelMsg = (k?: string) => !!k?.startsWith("account.level.") || !!k?.startsWith("account.levelRequest.");

  const [ents, lessons, userRow, offers, pending, level, levelRequest] = await Promise.all([
    env.DB.prepare("SELECT podcast_id, source FROM entitlements WHERE user_id = ? ORDER BY created_at")
      .bind(session.user.id)
      .all<{ podcast_id: string; source: string }>(),
    getLessonState(session.user.id),
    env.DB.prepare("SELECT stripeCustomerId, marketingConsent FROM users WHERE id = ?")
      .bind(session.user.id)
      .first<{ stripeCustomerId: string | null; marketingConsent: number }>(),
    listUserOffers(session.user.id),
    getPendingOffer(session.user.id, session.user.email),
    getUserLevel(session.user.id),
    getOpenLevelRequest(session.user.id),
  ]);
  // Formularz „ustalmy mój poziom”: tylko konto bez poziomu i bez otwartego zgłoszenia.
  const privacy = !level.level && !levelRequest ? await getCurrentLegal("privacy", { fresh: true }) : null;
  const results = ents.results;
  const nowSec = Math.floor(Date.now() / 1000);
  const [t, podcasts] = await Promise.all([getT(), getPodcasts([...new Set([...results.map((r) => r.podcast_id), ...offers.flatMap((o) => o.ready)])])]);
  const byId = new Map(podcasts.map((p) => [p._id, p]));
  const numbers = await getPodcastNumbers(results.filter((r) => r.source !== "demo").map((r) => r.podcast_id));
  const { total, left } = lessons;
  const lessonPodcasts = await podcastLabels(lessons.booked.map((r) => r.podcast_id));
  const custom = new Set(offers.flatMap((o) => o.ready));
  const withdraw = await withdrawLinks(session.user.id, t);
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
      {!isLessonMsg(ok) && !isLevelMsg(ok) && notice(ok, "notice")}
      {!isLessonMsg(error) && !isLevelMsg(error) && notice(error, "error")}

      <section id="poziom" className={level.level ? undefined : "notice"}>
        <h2>{t("account.level.title")}</h2>
        {isLevelMsg(ok) && notice(ok, "notice")}
        {isLevelMsg(error) && notice(error, "error")}
        {level.level ? (
          <p>
            {t("account.level.current", { level: t(`level.${level.level}`) })} ·{" "}
            {level.verifiedAt
              ? t("account.level.verified", { date: formatDate(Date.parse(level.verifiedAt) / 1000) })
              : t("account.level.self")}
          </p>
        ) : levelRequest ? (
          <p>{t("account.levelRequest.sentAt", { date: formatDate(levelRequest.created_at) })}</p>
        ) : (
          <p>{t("account.level.missing")}</p>
        )}
        {privacy && (
          <form method="post" action="/api/account/level-request" className="form">
            <h3>{t("account.levelRequest.title")}</h3>
            <p>{t("account.levelRequest.intro")}</p>
            <label>
              {t("account.levelRequest.message")}
              <textarea name="message" rows={4} maxLength={2000} />
            </label>
            <label>
              {t("account.levelRequest.phone")}
              <PhoneInput errorText={t("account.levelRequest.errPhone")} />
            </label>
            <fieldset>
              <legend>{t("account.levelRequest.contact")}</legend>
              <label className="check">
                <input type="radio" name="contact" value="email" required defaultChecked />
                <span>{t("account.levelRequest.contact.email")}</span>
              </label>
              <label className="check">
                <input type="radio" name="contact" value="phone" />
                <span>{t("account.levelRequest.contact.phone")}</span>
              </label>
            </fieldset>
            <label className="check">
              <input type="checkbox" name="privacy" value={privacy.version} required />
              <span>
                {t("account.levelRequest.privacy")} (
                <Link href="/polityka-prywatnosci" target="_blank">
                  {t("signup.read")}
                </Link>
                )
              </span>
            </label>
            {!userRow?.marketingConsent && (
              <label className="check">
                <input type="checkbox" name="marketing" />
                <span>{t("signup.marketing")}</span>
              </label>
            )}
            <button type="submit">{t("account.levelRequest.submit")}</button>
          </form>
        )}
        {level.level && (
        <form method="post" action="/api/account/level" className="row">
          <select name="level" required defaultValue={level.level ?? ""}>
            <option value="" disabled>
              {t("signup.levelChoose")}
            </option>
            {LEVELS.map((l) => (
              <option key={l} value={l}>
                {t(`level.${l}`)}
              </option>
            ))}
          </select>
          <button type="submit">{t("account.level.change")}</button>
        </form>
        )}
        {level.level && <p className="muted">{t("account.level.note")}</p>}
      </section>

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
          {lessons.booked.length > 0 && (
            <>
              <h3>{t("account.lessons.scheduledTitle")}</h3>
              <ul>
                {lessons.booked.map((r) => {
                  const ahead = (r.start_ts ?? 0) - nowSec;
                  return (
                    <li key={r.id}>
                      {t("account.lessons.meeting1", { date: formatMeeting(r.meeting1_at ?? "") })}
                      {r.podcast_id && (
                        <small className="muted">
                          {" "}
                          · {t("account.lessons.podcast", { podcast: lessonPodcasts.get(r.podcast_id) ?? r.podcast_id })}
                        </small>
                      )}
                      {r.status === "pending" && (
                        <small className="muted">
                          {" "}
                          · {t("account.booking.awaiting", { date: formatDateTime(r.approval_deadline ?? nowSec) })}
                        </small>
                      )}
                      {r.reschedule_to && (
                        <small className="muted"> · {t("account.booking.rescheduleAwaiting", { date: formatMeeting(r.reschedule_to) })}</small>
                      )}
                      {ahead > 0 && Number(params.anuluj) === r.id ? (
                        // Ostrzeżenie przed anulowaniem: < 24 h przed lekcją przepada.
                        <ConfirmBox
                          message={t(
                            ahead >= CANCEL_NOTICE_SEC || r.status === "pending" ? "account.booking.confirmCancel" : "account.booking.confirmCancelLate",
                            { date: formatMeeting(r.meeting1_at ?? "") },
                          )}
                          confirmLabel={t("common.confirm")}
                          cancelLabel={t("common.dismiss")}
                          cancelHref="/konto#lekcje"
                          action="/api/lessons/cancel"
                        >
                          <input type="hidden" name="id" value={r.id} />
                        </ConfirmBox>
                      ) : ahead > 0 && (
                        <span className="row">
                          {r.status === "scheduled" && !r.reschedule_to && r.reschedule_count === 0 && ahead >= CANCEL_NOTICE_SEC && (
                            <Link href={`/konto/termin?zmiana=${r.id}`}>{t("account.booking.reschedule")}</Link>
                          )}
                          <Link href={`/konto?anuluj=${r.id}#lekcje`}>
                            {t(ahead >= CANCEL_NOTICE_SEC || r.status === "pending" ? "account.booking.cancel" : "account.booking.cancelLate")}
                          </Link>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {lessons.pending.length > 0 && (
            <p className="notice">
              {t("account.lessons.pending", { date: formatDate(lessons.pending[lessons.pending.length - 1].created_at) })}
            </p>
          )}
          {lessons.free > 0 && (
            <>
              <p>{t("account.lessons.free", { n: lessons.free })}</p>
              {lessons.validity.length > 0 && (
                <ul>
                  {lessons.validity.map((v) => (
                    <li key={v.expiresAt}>{t("account.lessons.validUntil", { n: v.n, date: formatDate(v.expiresAt) })}</li>
                  ))}
                </ul>
              )}
              <p>
                <Link className="button" href="/konto/termin">
                  {t("account.booking.book")}
                </Link>
              </p>
            </>
          )}
          {(withdraw.get("") ?? []).map((w) => (
            <p key={w.href}>
              <Link href={w.href}>{w.label}</Link>
            </p>
          ))}
          <p className="muted">{t("account.lessonsHint")}</p>
        </section>
      )}

      <h2>{t("account.podcasts")}</h2>
      {results.length === 0 && <p className="muted">{t("account.empty")}</p>}
      {results.map((r) => {
        const p = byId.get(r.podcast_id);
        if (!p) return null;
        return (
          <PodcastCard key={p._id} podcast={p} t={t} number={numbers.get(r.podcast_id)}
            addLessonHref={r.source !== "demo" && !p.isDemo ? `/zakup/lesson_addon?podcast=${encodeURIComponent(p._id)}` : undefined}
            withdraw={withdraw.get(r.podcast_id)}
            badge={
              r.source === "demo" ? t("account.demoBadge") : custom.has(r.podcast_id) ? t("account.customBadge") : undefined
            } />
        );
      })}
      <p>
        <Link href="/podcasty#dokup">{t("account.browse")}</Link>
      </p>

      {userRow?.stripeCustomerId && (
        <form method="post" action="/api/billing-portal">
          <button type="submit">{t("account.billing")}</button>
        </form>
      )}
    </main>
  );
}
