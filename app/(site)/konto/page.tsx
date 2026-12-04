import { env } from "cloudflare:workers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { formatDate } from "@/lib/format";
import { formatMeeting, getLessonState } from "@/lib/lessons";
import { messageKey, VERIFY_LINK_ERROR } from "@/lib/messages";
import { getPendingOffer, listUserOffers } from "@/lib/offers";
import { getUserLevel, LEVELS } from "@/lib/level";
import { getOpenLevelRequest } from "@/lib/levelRequests";
import { CANCEL_NOTICE_SEC } from "@/lib/lessonStatus";
import { listLessonHistory } from "@/lib/lessonHistory";
import LessonHistory from "@/app/_components/LessonHistory";
import { goodwillPurchases, listClaims } from "@/lib/claims";
import { listExtensions } from "@/lib/extension";
import { productName } from "@/lib/purchases";
import { getPodcastNumbers } from "@/lib/podcastNumber";
import { podcastLabels } from "@/lib/ownedPodcasts";
import { withdrawLinks } from "@/lib/refunds";
import { bookablePodcasts } from "@/lib/lessonScope";
import { getCurrentLegal, getPodcasts, getT, pick } from "@/lib/sanity";
import { getSession } from "@/lib/session";
import PodcastCard from "../_components/PodcastCard";
import PhoneInput from "./PhoneInput";
import ConfirmBox from "@/app/_components/ConfirmBox";
import { refundable } from "@/lib/tutorRefund";
import { windowPending } from "@/lib/validity";

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string; anuluj?: string; nieobecny?: string; zwrot?: string; lekcje?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/logowanie");
  const params = await searchParams;
  const tab = params.lekcje === "historia" ? "historia" : "nadchodzace";
  const ok = messageKey(params.ok, ["account."]);
  const error = messageKey(params.error, ["account."], VERIFY_LINK_ERROR);
  // Komunikaty prośby o termin pokazujemy przy lekcjach, resztę na górze strony.
  const isLessonMsg = (k?: string) =>
    ["account.request.", "account.booking.", "account.tutorCancel.", "account.report.", "account.extension."].some((p) => !!k?.startsWith(p));
  const isClaimMsg = (k?: string) => !!k?.startsWith("account.goodwill.") || !!k?.startsWith("account.complaint.");
  const isLevelMsg = (k?: string) => !!k?.startsWith("account.level.") || !!k?.startsWith("account.levelRequest.");

  const [ents, lessons, userRow, offers, pending, level, levelRequest, history, extensions, goodwill, claims, paidCount] = await Promise.all([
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
    // Historia lekcji: odbyte, przepadłe, anulowane ze zdarzeniami; link zgłoszenia w oknie 72 h.
    listLessonHistory(session.user.id),
    listExtensions(session.user.id),
    goodwillPurchases(session.user.id),
    listClaims({ userId: session.user.id }),
    env.DB.prepare("SELECT COUNT(*) AS n FROM purchases WHERE user_id = ? AND status = 'paid'")
      .bind(session.user.id)
      .first<{ n: number }>(),
  ]);
  // Formularz „ustalmy mój poziom”: tylko konto bez poziomu i bez otwartego zgłoszenia.
  const privacy = !level.level && !levelRequest ? await getCurrentLegal("privacy", { fresh: true }) : null;
  const results = ents.results;
  const nowSec = Math.floor(Date.now() / 1000);
  const [t, podcasts] = await Promise.all([getT(), getPodcasts([...new Set([...results.map((r) => r.podcast_id), ...offers.flatMap((o) => o.ready)])])]);
  // Lekcje z zamówienia specjalnego i z prezentu pokazujemy osobno; zakupy z oknem są niżej (przedłużenie).
  const offerPurchaseIds = new Set(offers.map((o) => o.purchase_id).filter((x): x is number => x !== null));
  const extensionIds = new Set(extensions.map((x) => x.purchaseId));
  const ownSources = lessons.sources.filter((v) => v.purchaseId === null || !extensionIds.has(v.purchaseId));
  const byId = new Map(podcasts.map((p) => [p._id, p]));
  const numbers = await getPodcastNumbers(results.filter((r) => r.source !== "demo").map((r) => r.podcast_id));
  const { total } = lessons;
  const lessonPodcasts = await podcastLabels([...lessons.booked, ...lessons.tutorCancelled].map((r) => r.podcast_id));
  const canRefund = new Set(
    (await Promise.all(lessons.tutorCancelled.map(async (r) => ((await refundable(r)) ? r.id : null)))).filter((x): x is number => x !== null),
  );
  const tutorAbsentRows = lessons.tutorCancelled.filter((r) => r.cancel_reason === "tutor_absent");
  const cancelledByTutor = lessons.tutorCancelled.filter((r) => r.cancel_reason !== "tutor_absent");
  const tutorRows = (kind: "cancel" | "absent", rows: typeof lessons.tutorCancelled) =>
    rows.length > 0 && (
      <>
        <h3>{t(`account.tutorCancel.${kind}Title`)}</h3>
        <ul>
                {rows.map((r) => (
                  <li key={r.id} id={`lekcja-${r.id}`} className="notice">
                    {t(`account.tutorCancel.${kind}Line`, { date: formatMeeting(r.meeting1_at ?? "") })}
                    {r.podcast_id && (
                      <small className="muted"> · {t("account.lessons.podcast", { podcast: lessonPodcasts.get(r.podcast_id) ?? r.podcast_id })}</small>
                    )}
                    <br />
                    <small className="muted">{t(canRefund.has(r.id) ? `account.tutorCancel.${kind}Choose` : `account.tutorCancel.${kind}ChooseNoRefund`)}</small>
                    {Number(params.zwrot) === r.id ? (
                      <ConfirmBox
                        message={t("account.tutorCancel.confirmRefund", { date: formatMeeting(r.meeting1_at ?? "") })}
                        confirmLabel={t("common.confirm")}
                        cancelLabel={t("common.dismiss")}
                        cancelHref="/konto#lekcje"
                        action="/api/lessons/refund"
                      >
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="confirm" value="on" />
                      </ConfirmBox>
                    ) : (
                      <span className="row">
                        <Link className="button" href={`/konto/termin?zmiana=${r.id}`}>
                          {t("account.tutorCancel.newDate")}
                        </Link>
                        {canRefund.has(r.id) && <Link href={`/konto?zwrot=${r.id}#lekcja-${r.id}`}>{t("account.tutorCancel.refund")}</Link>}
                      </span>
                    )}
                  </li>
                ))}
        </ul>
      </>
    );
  const products = new Map(
    await Promise.all(
      [...new Set([...extensions.map((x) => x.productType), ...goodwill.map((g) => g.product_type)])].map(
        async (k) => [k, await productName(k)] as const,
      ),
    ),
  );
  const late = Number(env.LATE_GRACE_MIN) || 10;
  const custom = new Set(offers.flatMap((o) => o.ready));
  // Wolna lekcja pasuje do podcastu → „Umów lekcję” zamiast „Dokup lekcję” (lekcja z zamówienia tylko do jego podcastów).
  const bookable = await bookablePodcasts(session.user.id, [
    ...new Set([...results.filter((r) => r.source !== "demo").map((r) => r.podcast_id), ...custom]),
  ]);
  const bookHref = (id: string) => `/konto/termin?podcast=${encodeURIComponent(id)}`;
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
      {!isLessonMsg(ok) && !isLevelMsg(ok) && !isClaimMsg(ok) && notice(ok, "notice")}
      {!isLessonMsg(error) && !isLevelMsg(error) && !isClaimMsg(error) && notice(error, "error")}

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
              {o.lessons > 0 && o.custom_podcasts > 0 && !o.window_started_at && (
                <p className="muted">{t("account.lessons.windowPending")}</p>
              )}
              {o.custom_podcasts > 0 && (
                <>
                  <p>{t("account.offers.ready", { n: o.ready.length, total: o.custom_podcasts })}</p>
                  {o.ready.length > 0 && (
                    <ul>
                      {o.ready.map((id) => (
                        <li key={id}>
                          <Link href={`/podcast/${encodeURIComponent(id)}`}>{pick(byId.get(id)?.title) ?? id}</Link>
                          {bookable.has(id) && (
                            <>
                              {" · "}
                              <Link href={bookHref(id)}>{t("account.booking.book")}</Link>
                            </>
                          )}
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
          <p>
            <strong>
              {t("account.lessons.summary", { total, free: lessons.free, booked: lessons.booked.length, used: lessons.used })}
            </strong>
            {cancelledByTutor.length > 0 && <> {t("account.lessons.summaryCancelled", { n: cancelledByTutor.length })}</>}
            {tutorAbsentRows.length > 0 && <> {t("account.lessons.summaryAbsent", { n: tutorAbsentRows.length })}</>}
          </p>
          {isLessonMsg(ok) && notice(ok, "notice")}
          {isLessonMsg(error) && notice(error, "error")}
          {tutorRows("cancel", cancelledByTutor)}
          {tutorRows("absent", tutorAbsentRows)}
          <nav className="row" aria-label={t("account.lessons.tabsLabel")}>
            {tab === "nadchodzace" ? <strong aria-current="page">{t("account.lessons.tabUpcoming", { n: lessons.booked.length })}</strong> : <Link href="/konto?lekcje=nadchodzace#lekcje">{t("account.lessons.tabUpcoming", { n: lessons.booked.length })}</Link>}
            {tab === "historia" ? <strong aria-current="page">{t("account.lessons.tabHistory", { n: history.length })}</strong> : <Link href="/konto?lekcje=historia#lekcje">{t("account.lessons.tabHistory", { n: history.length })}</Link>}
          </nav>
          {tab === "nadchodzace" && lessons.booked.length === 0 && <p className="muted">{t("account.lessons.upcomingEmpty")}</p>}
          {tab === "nadchodzace" && lessons.booked.length > 0 && (
            <>
              <ul>
                {lessons.booked.map((r) => {
                  const ahead = (r.start_ts ?? 0) - nowSec;
                  const early = ahead >= CANCEL_NOTICE_SEC;
                  return (
                    <li key={r.id}>
                      {t("account.lessons.meeting1", { date: formatMeeting(r.meeting1_at ?? "") })}
                      {r.podcast_id && (
                        <small className="muted">
                          {" "}
                          · {t("account.lessons.podcast", { podcast: lessonPodcasts.get(r.podcast_id) ?? r.podcast_id })}
                        </small>
                      )}
                      {ahead <= 0 &&
                        (Number(params.nieobecny) === r.id ? (
                          <ConfirmBox
                            message={t("account.booking.confirmTutorAbsent", { date: formatMeeting(r.meeting1_at ?? "") })}
                            confirmLabel={t("common.confirm")}
                            cancelLabel={t("common.dismiss")}
                            cancelHref="/konto#lekcje"
                            action="/api/lessons/tutor-absent"
                          >
                            <input type="hidden" name="id" value={r.id} />
                          </ConfirmBox>
                        ) : (
                          <span className="row">
                            <Link href={`/konto?nieobecny=${r.id}#lekcje`}>{t("account.booking.tutorAbsent")}</Link>
                          </span>
                        ))}
                      {ahead > 0 && Number(params.anuluj) === r.id ? (
                        // Ostrzeżenie przed anulowaniem: < 12 h przed lekcją przepada.
                        <ConfirmBox
                          message={t(early ? "account.booking.confirmCancel" : "account.booking.confirmCancelLate", {
                            date: formatMeeting(r.meeting1_at ?? ""),
                          })}
                          confirmLabel={t("common.confirm")}
                          cancelLabel={t("common.dismiss")}
                          cancelHref="/konto#lekcje"
                          action="/api/lessons/cancel"
                        >
                          <input type="hidden" name="id" value={r.id} />
                        </ConfirmBox>
                      ) : (
                        ahead > 0 && (
                          <span className="row">
                            {early && <Link href={`/konto/termin?zmiana=${r.id}`}>{t("account.booking.reschedule")}</Link>}
                            <Link href={`/konto?anuluj=${r.id}#lekcje`}>{t(early ? "account.booking.cancel" : "account.booking.cancelLate")}</Link>
                          </span>
                        )
                      )}
                    </li>
                  );
                })}
              </ul>
              <p className="muted">{t("account.lessons.lateNote", { late })}</p>
            </>
          )}
          {tab === "historia" && (
            <>
              <h3 id="historia">{t("history.title")}</h3>
              <LessonHistory rows={history} t={t} mode="student" />
            </>
          )}
          {lessons.pending.length > 0 && (
            <p className="notice">
              {t("account.lessons.pending", { date: formatDate(lessons.pending[lessons.pending.length - 1].created_at) })}
            </p>
          )}
          {lessons.free > 0 && (
            <>
              {ownSources.length > 0 && (
                <ul>
                  {ownSources.map((v) => (
                    <li key={`${v.purchaseId}-${v.source}-${v.expiresAt}`}>
                      {t("account.lessons.sourceLine", {
                        source: t(v.purchaseId !== null && offerPurchaseIds.has(v.purchaseId) ? "account.lessons.sourceOffer" : "account.lessons.sourceGift"),
                        n: v.n,
                        date: formatDate(v.expiresAt),
                      })}
                    </li>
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
          {extensions.length > 0 && (
            <>
              <h3>{t("account.extension.title")}</h3>
              <ul>
                {extensions.map((x) => (
                  <li key={x.purchaseId}>
                    {t("account.extension.line", {
                      product: products.get(x.productType) ?? x.productType,
                      date: formatDate(x.createdAt),
                      until: formatDate(x.windowEnd),
                      n: x.free,
                    })}{" "}
                    {x.canExtend ? (
                      <form method="post" action="/api/account/extend" className="row">
                        <input type="hidden" name="purchase" value={x.purchaseId} />
                        <button type="submit">{t("account.extension.submit", { weeks: Number(env.EXTENSION_WEEKS) || 2 })}</button>
                      </form>
                    ) : (
                      <small className="muted">{t("account.extension.next", { date: formatDate(x.availableAt) })}</small>
                    )}
                  </li>
                ))}
              </ul>
              <p className="muted">{t("account.extension.hint")}</p>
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

      {(paidCount?.n ?? 0) > 0 && (
        <section id="zwroty">
          <h2>{t("account.claims.title")}</h2>
          {isClaimMsg(ok) && notice(ok, "notice")}
          {isClaimMsg(error) && notice(error, "error")}
          {claims.length > 0 && (
            <ul>
              {claims.map((c) => (
                <li key={c.id}>
                  {t(`account.claims.kind.${c.kind}`)} #{c.id} · {formatDate(c.created_at)} · {t(`account.claims.status.${c.status}`)}
                  {c.status === "open" && ` · ${t("account.claims.due", { date: formatDate(c.due_at) })}`}
                  {c.decision_note && <small className="muted"> · {c.decision_note}</small>}
                </li>
              ))}
            </ul>
          )}
          {goodwill.length > 0 && (
            <details>
              <summary>{t("account.goodwill.title")}</summary>
              <p className="muted">{t("account.goodwill.hint", { days: Number(env.GOODWILL_DAYS) || 28 })}</p>
              <form method="post" action="/api/account/goodwill" className="form">
                <label>
                  {t("account.goodwill.purchase")}
                  <select name="purchase" required defaultValue={goodwill.length === 1 ? goodwill[0].id : ""}>
                    {goodwill.length > 1 && <option value="">—</option>}
                    {goodwill.map((g) => (
                      <option key={g.id} value={g.id}>
                        {products.get(g.product_type) ?? g.product_type} · {formatDate(g.created_at)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t("account.goodwill.message")}
                  <textarea name="message" required rows={3} maxLength={2000} />
                </label>
                <button type="submit">{t("account.goodwill.submit")}</button>
              </form>
            </details>
          )}
          <details>
            <summary>{t("account.complaint.title")}</summary>
            <p className="muted">{t("account.complaint.hint", { days: Number(env.CLAIM_RESPONSE_DAYS) || 14 })}</p>
            <form method="post" action="/api/account/complaint" className="form">
              <label>
                {t("account.complaint.message")}
                <textarea name="message" required rows={3} maxLength={2000} />
              </label>
              <button type="submit">{t("account.complaint.submit")}</button>
            </form>
          </details>
        </section>
      )}

      <h2>{t("account.podcasts")}</h2>
      {results.length === 0 && <p className="muted">{t("account.empty")}</p>}
      {results.map((r) => {
        const p = byId.get(r.podcast_id);
        if (!p) return null;
        return (
          <PodcastCard key={p._id} podcast={p} t={t} number={numbers.get(r.podcast_id)}
            bookHref={r.source !== "demo" && !p.isDemo && bookable.has(p._id) ? bookHref(p._id) : undefined}
            addLessonHref={r.source !== "demo" && !p.isDemo && !bookable.has(p._id) ? `/zakup/lesson_addon?podcast=${encodeURIComponent(p._id)}` : undefined}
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
