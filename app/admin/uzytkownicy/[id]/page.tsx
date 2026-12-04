import { env } from "cloudflare:workers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatDate, formatDateTime } from "@/lib/format";
import { getPodcastNumbers } from "@/lib/podcastNumber";
import LessonHistory from "@/app/_components/LessonHistory";
import { listLessonHistory } from "@/lib/lessonHistory";
import { getAllPodcasts, getT, pick, type T } from "@/lib/sanity";
import { formatPLN } from "@/lib/stripe";
import { formatMeeting, getLessonState, type LessonRow } from "@/lib/lessons";
import {
  addComplaint,
  cancelLessonRequest,
  completeLesson,
  noShowLesson,
  restoreLessonAction,
  giftLessons,
  giftPodcast,
  faultRefundAction,
  withdrawalAction,
  revokeGift,
  scheduleLesson,
  useLesson,
  verifyLevel,
} from "./actions";
import { LEVELS } from "@/lib/level";
import { getOpenLevelRequest } from "@/lib/levelRequests";
import ConfirmBox from "@/app/_components/ConfirmBox";
import { quoteRefund, type RefundQuote } from "@/lib/refunds";
import { allocateGrants, windowPending } from "@/lib/validity";
import { listClaims } from "@/lib/claims";
import { listOwnedPodcasts, type OwnedPodcast } from "@/lib/ownedPodcasts";

/** Formularz terminu lekcji (jedno spotkanie 50'), czas lokalny. */
function ScheduleForm({
  userId,
  row,
  owned,
  t,
}: {
  userId: string;
  row: LessonRow | null;
  owned: OwnedPodcast[];
  t: (k: string) => string;
}) {
  // Zmiana umówionego terminu idzie przez ostrzeżenie (GET na tę stronę z ?zmien=…&termin=…).
  if (row?.status === "scheduled") {
    return (
      <form method="get" action={`/admin/uzytkownicy/${userId}#lekcje`} className="row">
        <input type="hidden" name="zmien" value={row.id} />
        <label>
          {t("admin.schedule.meeting1")}
          <input type="datetime-local" name="termin" required defaultValue={row.meeting1_at ?? undefined} />
        </label>
        <button type="submit">{t("admin.schedule.update")}</button>
      </form>
    );
  }
  return (
    <form action={scheduleLesson.bind(null, userId, row?.id ?? null)} className="row">
      <label>
        {t("admin.schedule.meeting1")}
        <input type="datetime-local" name="meeting1" required defaultValue={row?.meeting1_at ?? undefined} />
      </label>
      {/* Każda lekcja dotyczy podcastu z konta kursanta (kupionego albo z prezentu). */}
      <label>
        {t("admin.schedule.podcast")}
        <select name="podcast" required defaultValue={row?.podcast_id ?? (owned.length === 1 ? owned[0].id : "")}>
          {owned.length !== 1 && <option value="">—</option>}
          {owned.map((p) => (
            <option key={p.id} value={p.id}>
              {p.number} · {p.title}
            </option>
          ))}
        </select>
      </label>
      <button type="submit">{t("admin.schedule.submit")}</button>
    </form>
  );
}

/**
 * Zwroty przy zakupie: „Odstąpienie (14 dni)” z wyliczeniem i „Zwrot z mojej winy” z kwotą od admina.
 * Wyliczenie widoczne w panelu, żeby kwota była sprawdzalna (to samo idzie w e-mailu do kursanta).
 */
function RefundForms({ userId, q, t }: { userId: string; q: RefundQuote; t: T }) {
  const zl = (g: number) => (g / 100).toFixed(2);
  return (
    <details>
      <summary>{t("admin.refund.title", { left: formatPLN(q.left) })}</summary>
      {q.catalogValue !== null && (
        <p className="muted">
          {t("admin.refund.calc", {
            paid: formatPLN(q.paid),
            lessons: q.undone,
            lessonValue: formatPLN(q.lessonValue),
            catalogValue: formatPLN(q.catalogValue),
            amount: formatPLN(q.proportional ?? 0),
          })}
        </p>
      )}
      {q.canWithdraw ? (
        <form action={withdrawalAction.bind(null, userId, q.purchaseId)} className="row">
          <label className="check">
            <input type="checkbox" name="confirm" required />
            <span>{t("admin.refund.confirm")}</span>
          </label>
          <button type="submit">
            {t("admin.refund.withdrawal", { amount: formatPLN(q.proportional ?? 0), date: formatDate(q.withdrawalUntil) })}
          </button>
        </form>
      ) : (
        <p className="muted">{t("admin.refund.noWithdrawal", { date: formatDate(q.withdrawalUntil) })}</p>
      )}
      <form action={faultRefundAction.bind(null, userId, q.purchaseId)} className="form">
        <label>
          {t("admin.refund.faultAmount", { max: formatPLN(q.left) })}
          <input
            name="amount"
            inputMode="decimal"
            required
            pattern={"\\d+([.,]\\d{1,2})?"}
            defaultValue={zl(q.proportional ?? q.left)}
          />
        </label>
        {q.undone > 0 && (
          <>
            <label className="check">
              <input type="radio" name="lessons" value="take" defaultChecked />
              <span>{t("admin.refund.takeLessons", { n: q.undone })}</span>
            </label>
            <label className="check">
              <input type="radio" name="lessons" value="keep" />
              <span>{t("admin.refund.keepLessons", { n: q.undone })}</span>
            </label>
          </>
        )}
        <label className="check">
          <input type="checkbox" name="confirm" required />
          <span>{t("admin.refund.confirm")}</span>
        </label>
        <button type="submit">{t("admin.refund.fault")}</button>
      </form>
    </details>
  );
}

type User = {
  id: string;
  name: string;
  email: string;
  emailVerified: number;
  role: string;
  marketingConsent: number;
  termsVersionAccepted: string | null;
  privacyVersionAccepted: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  level: string | null;
  levelDeclaredAt: string | null;
  levelVerifiedAt: string | null;
};

const isoDate = (v: string) => formatDate(Date.parse(v) / 1000);

/** Powód zmiany salda z zdarzeń rezerwacji: pierwsza przyczyna z listy, od najważniejszej (klucze history.event.*). */
const REASONS = ["tutor_absent", "conflict_cancelled", "tutor_cancelled", "forfeited_no_show", "forfeited_late_cancel", "claim_accepted", "cancelled_student"];
function ledgerReason(events: string | null): string | null {
  if (!events) return null;
  const list = events.split(",").map((e) => (e.endsWith(":tutor_absent") ? "tutor_absent" : e.split(":")[0]));
  return REASONS.find((r) => list.includes(r)) ?? null;
}

export default async function AdminUser({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string; anuluj?: string; zmien?: string; termin?: string; przywroc?: string; nieobecnosc?: string; lekcje?: string }>;
}) {
  const { id } = await params;
  const { error, ok, anuluj, zmien, termin, przywroc, nieobecnosc, lekcje: lekcjeTab } = await searchParams;
  const showHistory = lekcjeTab === "historia" || !!przywroc;
  const user = await env.DB.prepare(
    `SELECT id, name, email, emailVerified, role, marketingConsent, termsVersionAccepted, privacyVersionAccepted,
            createdAt, lastLoginAt, level, levelDeclaredAt, levelVerifiedAt FROM users WHERE id = ?`,
  )
    .bind(id)
    .first<User>();
  if (!user) notFound();

  const [t, podcasts, ents, balance, purchases, ledger, lessons, grants, levelRequest, past, claims] = await Promise.all([
    getT(),
    getAllPodcasts(),
    env.DB.prepare("SELECT podcast_id, source, created_at FROM entitlements WHERE user_id = ? ORDER BY created_at")
      .bind(id)
      .all<{ podcast_id: string; source: string; created_at: number }>(),
    env.DB.prepare("SELECT lessons_total, lessons_used FROM lesson_balance WHERE user_id = ?")
      .bind(id)
      .first<{ lessons_total: number; lessons_used: number }>(),
    env.DB.prepare(
      `SELECT p.id, p.product_type, p.amount_pln, p.status, p.created_at, p.lessons_granted,
              p.refunded_amount, p.dispute_status
       FROM purchases p
       WHERE p.user_id = ? ORDER BY p.created_at DESC`,
    )
      .bind(id)
      .all<{
        id: number;
        product_type: string;
        amount_pln: number;
        status: string;
        created_at: number;
        lessons_granted: number;
        refunded_amount: number;
        dispute_status: string | null;
      }>(),
    env.DB.prepare(
      `SELECT l.id, l.kind, l.delta_total, l.delta_used, l.created_at, l.purchase_id, l.booking_id,
              p.product_type, r.meeting1_at AS booking_at, r.podcast_id AS booking_podcast,
              (SELECT group_concat(e.kind || ':' || COALESCE(e.note, ''), ',') FROM lesson_events e WHERE e.booking_id = l.booking_id) AS booking_events
       FROM lesson_ledger l
       LEFT JOIN purchases p ON p.id = l.purchase_id
       LEFT JOIN lesson_requests r ON r.id = l.booking_id
       WHERE l.user_id = ? ORDER BY l.created_at DESC, l.id DESC`,
    )
      .bind(id)
      .all<{
        id: number;
        kind: string;
        delta_total: number;
        delta_used: number;
        created_at: number;
        purchase_id: number | null;
        booking_id: number | null;
        product_type: string | null;
        booking_at: string | null;
        booking_podcast: string | null;
        booking_events: string | null;
      }>(),
    getLessonState(id),
    allocateGrants(env.DB, id),
    getOpenLevelRequest(id),
    // Historia lekcji (odbyte, przepadłe, anulowane) ze zdarzeniami; „Przywróć lekcję” przy odbytych i przepadłych.
    listLessonHistory(id, 100),
    listClaims({ userId: id }),
  ]);
  // Wycena „Zwrot za niewykorzystane” dla zakupów, przy których to możliwe.
  const quotes = new Map(
    (await Promise.all(purchases.results.map((p) => quoteRefund(id, p.id)))).flatMap((q) => (q ? [[q.purchaseId, q]] : [])),
  );
  const title = new Map(podcasts.map((p) => [p._id, pick(p.title) ?? p._id]));
  const numbers = await getPodcastNumbers(ents.results.map((e) => e.podcast_id));
  const owned = new Set(ents.results.map((e) => e.podcast_id));
  const ownedPodcasts = await listOwnedPodcasts(id);
  const podcastLabel = (pid: string | null) =>
    pid ? `${numbers.get(pid) ?? pid} · ${title.get(pid) ?? pid}` : "—";
  const total = balance?.lessons_total ?? 0;
  const used = balance?.lessons_used ?? 0;

  return (
    <>
      <p>
        <Link href="/admin/uzytkownicy">← {t("admin.nav.users")}</Link>
      </p>
      <h1>{user.name}</h1>
      <p className="muted">
        {user.email} · {user.emailVerified ? t("admin.users.verified") : t("admin.users.unverified")}
        {user.role === "admin" && ` · ${t("admin.users.admin")}`}
        <br />
        {t("admin.users.legal", {
          terms: user.termsVersionAccepted ?? "—",
          privacy: user.privacyVersionAccepted ?? "—",
        })}{" "}
        · {user.marketingConsent ? t("admin.users.marketingYes") : t("admin.users.marketingNo")}
      </p>

      {error && <p className="error" role="alert">{t(error)}</p>}
      {ok && <p className="notice">{t(ok)}</p>}

      <section id="poziom">
        <h2>{t("admin.level.title")}</h2>
        <p>
          {user.level ? t(`level.${user.level}`) : t("admin.level.none")}
          {user.level &&
            ` · ${
              user.levelVerifiedAt
                ? t("admin.level.verified", { date: isoDate(user.levelVerifiedAt) })
                : t("admin.level.self", { date: user.levelDeclaredAt ? isoDate(user.levelDeclaredAt) : "—" })
            }`}
        </p>
        {levelRequest && (
          <div className="notice">
            <p>
              <strong>{t("admin.levelRequest.title", { date: formatDate(levelRequest.created_at) })}</strong>
            </p>
            <p>
              {t("admin.levelRequest.contact", { contact: t(`account.levelRequest.contact.${levelRequest.contact_pref ?? "email"}`) })}
              {levelRequest.phone && ` · ${levelRequest.phone}`}
            </p>
            {levelRequest.message && <p style={{ whiteSpace: "pre-wrap" }}>{levelRequest.message}</p>}
            <small className="muted">{t("admin.levelRequest.hint")}</small>
          </div>
        )}
        <form action={verifyLevel.bind(null, id)} className="row">
          <select name="level" required defaultValue={user.level ?? ""}>
            <option value="" disabled>—</option>
            {LEVELS.map((l) => (
              <option key={l} value={l}>
                {t(`level.${l}`)}
              </option>
            ))}
          </select>
          <button type="submit">{t("admin.level.submit")}</button>
        </form>
        <small className="muted">{t("admin.level.hint")}</small>
      </section>

      <section id="lekcje" className={lessons.pending.length > 0 ? "notice" : undefined}>
        <h2>{t("admin.schedule.title")}</h2>
        <p>
          {t("admin.lessons.balance", { left: total - used, total, used })} ·{" "}
          {t("admin.schedule.summary", { scheduled: lessons.scheduled.length, pending: lessons.pending.length })}
        </p>
        {lessons.scheduled.length > total - used && (
          <p className="error" role="alert">
            {t("admin.schedule.overbooked", { scheduled: lessons.scheduled.length, left: total - used })}
          </p>
        )}
        {lessons.pending.map((r) => (
          <article key={r.id} className="card">
            <p>
              <strong>{t("admin.schedule.request", { date: formatDate(r.created_at) })}</strong> {r.message ?? "—"}
            </p>
            <ScheduleForm userId={id} row={r} owned={ownedPodcasts} t={t} />
            {Number(anuluj) === r.id ? (
              <ConfirmBox
                message={t("admin.schedule.confirmCancelRequest", { name: user.name })}
                confirmLabel={t("admin.common.confirm")}
                cancelLabel={t("admin.common.dismiss")}
                cancelHref={`/admin/uzytkownicy/${id}#lekcje`}
                action={cancelLessonRequest.bind(null, id, r.id)}
              />
            ) : (
              <Link href={`/admin/uzytkownicy/${id}?anuluj=${r.id}#lekcje`}>{t("admin.schedule.cancelRequest")}</Link>
            )}
          </article>
        ))}
        <nav className="row" aria-label={t("account.lessons.tabsLabel")}>
          {showHistory ? (
            <Link href={`/admin/uzytkownicy/${id}#lekcje`}>{t("account.lessons.tabUpcoming", { n: lessons.scheduled.length })}</Link>
          ) : (
            <strong aria-current="page">{t("account.lessons.tabUpcoming", { n: lessons.scheduled.length })}</strong>
          )}
          {showHistory ? (
            <strong aria-current="page">{t("account.lessons.tabHistory", { n: past.length })}</strong>
          ) : (
            <Link href={`/admin/uzytkownicy/${id}?lekcje=historia#lekcje`}>{t("account.lessons.tabHistory", { n: past.length })}</Link>
          )}
        </nav>
        {!showHistory && (
          <>
        {lessons.scheduled.map((r) => (
          <article key={r.id} className="card">
            <p>
              <strong>{t("admin.schedule.scheduled")}</strong> {formatMeeting(r.meeting1_at ?? "")} (50 min)
            </p>
            <p>{t("admin.schedule.podcastLine", { podcast: podcastLabel(r.podcast_id) })}</p>
            {r.message && <p className="muted">{r.message}</p>}
            {Number(zmien) === r.id && termin ? (
              <ConfirmBox
                message={t("admin.schedule.confirmChange", {
                  name: user.name,
                  from: formatMeeting(r.meeting1_at ?? ""),
                  to: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(termin) ? formatMeeting(termin) : termin,
                })}
                confirmLabel={t("admin.common.confirm")}
                cancelLabel={t("admin.common.dismiss")}
                cancelHref={`/admin/uzytkownicy/${id}#lekcje`}
                action={scheduleLesson.bind(null, id, r.id)}
              >
                <input type="hidden" name="meeting1" value={termin} />
              </ConfirmBox>
            ) : Number(nieobecnosc) === r.id ? (
              <ConfirmBox
                message={t("admin.calendar.confirmNoShow", {
                  name: user.name,
                  date: formatMeeting(r.meeting1_at ?? ""),
                  late: Number(env.LATE_GRACE_MIN) || 10,
                })}
                confirmLabel={t("admin.common.confirm")}
                cancelLabel={t("admin.common.dismiss")}
                cancelHref={`/admin/uzytkownicy/${id}#lekcje`}
                action={noShowLesson.bind(null, id, r.id)}
              />
            ) : Number(anuluj) === r.id ? (
              <ConfirmBox
                message={t("admin.schedule.confirmCancel", { name: user.name, date: formatMeeting(r.meeting1_at ?? "") })}
                confirmLabel={t("admin.common.confirm")}
                cancelLabel={t("admin.common.dismiss")}
                cancelHref={`/admin/uzytkownicy/${id}#lekcje`}
                action={cancelLessonRequest.bind(null, id, r.id)}
              />
            ) : (
              <>
                <ScheduleForm userId={id} row={r} owned={ownedPodcasts} t={t} />
                <div className="row">
                  <form action={completeLesson.bind(null, id, r.id)}>
                    <button type="submit">{t("admin.schedule.complete")}</button>
                  </form>
                  {r.start_ts !== null && r.start_ts <= Math.floor(Date.now() / 1000) && (
                    <Link href={`/admin/uzytkownicy/${id}?nieobecnosc=${r.id}#lekcje`}>{t("admin.calendar.noShow")}</Link>
                  )}
                  <Link href={`/admin/uzytkownicy/${id}?anuluj=${r.id}#lekcje`}>{t("admin.schedule.cancelScheduled")}</Link>
                </div>
              </>
            )}
          </article>
        ))}
        {lessons.tutorCancelled.map((r) => (
          <article key={r.id} className="card">
            <p>
              <strong>{t("admin.schedule.tutorCancelled")}</strong> {formatMeeting(r.meeting1_at ?? "")} ·{" "}
              {t(`admin.calendar.reason.${r.cancel_reason ?? "tutor"}`)}
              {r.tutor_cancelled_at && <small className="muted"> · {formatDateTime(r.tutor_cancelled_at)}</small>}
            </p>
            <p>{t("admin.schedule.podcastLine", { podcast: podcastLabel(r.podcast_id) })}</p>
            <p className="muted">{t("admin.schedule.tutorCancelledHint")}</p>
          </article>
        ))}
          </>
        )}
        {showHistory && (
          <>
        <h3>{t("history.title")}</h3>
        <LessonHistory
          rows={past}
          t={t}
          mode="admin"
          extra={(r) =>
            r.status === "cancelled" ? null : Number(przywroc) === r.id ? (
              <ConfirmBox
                message={t("admin.schedule.confirmRestore", { name: user.name, date: formatMeeting(r.meeting1_at) })}
                confirmLabel={t("admin.common.confirm")}
                cancelLabel={t("admin.common.dismiss")}
                cancelHref={`/admin/uzytkownicy/${id}#lekcje`}
                action={restoreLessonAction.bind(null, id, r.id)}
              />
            ) : (
              <Link href={`/admin/uzytkownicy/${id}?przywroc=${r.id}#lekcje`}>{t("admin.schedule.restore")}</Link>
            )
          }
        />
          </>
        )}
        {total - used - lessons.scheduled.length > 0 && (
          <>
            <h3>{t("admin.schedule.newTitle")}</h3>
            <ScheduleForm userId={id} row={null} owned={ownedPodcasts} t={t} />
          </>
        )}
      </section>

      <section id="zgloszenia" className={claims.some((c) => c.status === "open") ? "notice" : undefined}>
        <h2>{t("admin.claims.title")}</h2>
        {claims.length === 0 && <p className="muted">{t("admin.claims.empty")}</p>}
        <ul>
          {claims.map((c) => (
            <li key={c.id}>
              {t(`admin.claims.kind.${c.kind}`)} #{c.id} · {formatDate(c.created_at)} · {t(`admin.claims.status.${c.status}`)}
              {c.status === "open" && ` · ${t("admin.claims.due", { date: formatDateTime(c.due_at) })}`}{" "}
              <Link href={`/admin/zgloszenia#zgloszenie-${c.id}`}>{t("admin.claims.open")}</Link>
            </li>
          ))}
        </ul>
        <details>
          <summary>{t("admin.claims.addTitle")}</summary>
          <form action={addComplaint.bind(null, id)} className="form">
            <label>
              {t("admin.claims.purchase")}
              <select name="purchase" defaultValue="">
                <option value="">—</option>
                {purchases.results.map((p) => (
                  <option key={p.id} value={p.id}>
                    #{p.id} · {t(`admin.product.${p.product_type}`)} · {formatDate(p.created_at)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("admin.claims.message")}
              <textarea name="message" required rows={3} maxLength={2000} />
            </label>
            <button type="submit">{t("admin.claims.add")}</button>
          </form>
        </details>
      </section>

      <section>
        <h2>{t("admin.purchases.title")}</h2>
        {purchases.results.length === 0 && <p className="muted">{t("admin.purchases.empty")}</p>}
        {purchases.results.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>{t("admin.purchases.colProduct")}</th>
                <th>{t("admin.purchases.colAmount")}</th>
                <th>{t("admin.purchases.colStatus")}</th>
                <th>{t("admin.purchases.colDetails")}</th>
                <th>{t("admin.purchases.colDate")}</th>
              </tr>
            </thead>
            <tbody>
              {purchases.results.map((p) => (
                <tr key={p.id}>
                  <td>{p.id}</td>
                  <td>{t(`admin.product.${p.product_type}`)}</td>
                  <td>{formatPLN(p.amount_pln)}</td>
                  <td className={p.status === "needs_review" ? "error" : undefined}>{t(`admin.status.${p.status}`)}</td>
                  <td>
                    {p.lessons_granted > 0 && t("admin.purchases.lessons", { n: p.lessons_granted })}
                    {p.refunded_amount > 0 && ` · ${t("admin.purchases.refunded", { amount: formatPLN(p.refunded_amount) })}`}
                    {p.dispute_status && (
                      <strong className="error"> · {t(`admin.dispute.${p.dispute_status === "open" || p.dispute_status === "won" || p.dispute_status === "lost" ? p.dispute_status : "other"}`)}</strong>
                    )}
                    {quotes.has(p.id) && <RefundForms userId={id} q={quotes.get(p.id)!} t={t} />}
                  </td>
                  <td>{formatDate(p.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <h2>{t("admin.lessons.title")}</h2>
        <p>{t("admin.lessons.balance", { left: total - used, total, used })}</p>
        <div className="row">
          <form action={giftLessons.bind(null, id)} className="row">
            <input name="lessons" type="number" defaultValue={1} min={-50} max={50} step={1} required />
            <button type="submit">{t("admin.gift.lessonsSubmit")}</button>
          </form>
          <form action={useLesson.bind(null, id)}>
            <button type="submit" disabled={total - used - lessons.scheduled.length <= 0}>
              {t("admin.lessons.useSubmit")}
            </button>
          </form>
        </div>
        <small className="muted">{t("admin.gift.lessonsHint")}</small>

        <h3>{t("admin.grants.title")}</h3>
        {grants.length === 0 && <p className="muted">{t("admin.ledger.empty")}</p>}
        <ul>
          {grants.map((g) => (
            <li key={g.id}>
              {t("admin.grants.row", {
                source: t(`admin.grants.source.${g.source}`),
                qty: g.qty - g.expired,
                free: g.free,
                date: windowPending(g.expires_at) ? t("admin.grants.windowPending") : formatDate(g.expires_at),
              })}
              {g.purchase_id !== null && ` (#${g.purchase_id})`}
            </li>
          ))}
        </ul>
        <small className="muted">{t("admin.grants.hint")}</small>

        <h3>{t("admin.ledger.title")}</h3>
        {ledger.results.length === 0 && <p className="muted">{t("admin.ledger.empty")}</p>}
        {ledger.results.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>{t("admin.ledger.colDate")}</th>
                <th>{t("admin.ledger.colEvent")}</th>
                <th>{t("admin.ledger.colChange")}</th>
              </tr>
            </thead>
            <tbody>
              {ledger.results.map((l) => (
                <tr key={l.id}>
                  <td>{formatDateTime(l.created_at)}</td>
                  <td>
                    {t(`admin.ledger.kind.${l.kind}`)}
                    {l.product_type && ` · ${t(`admin.product.${l.product_type}`)} (#${l.purchase_id})`}
                    {l.booking_id && l.booking_at && (
                      <>
                        {" "}
                        · <a href={`#lekcja-${l.booking_id}`}>#{l.booking_id}</a> {formatMeeting(l.booking_at)} · {podcastLabel(l.booking_podcast)}
                        {ledgerReason(l.booking_events) && ` · ${t(`history.event.${ledgerReason(l.booking_events)}`)}`}
                      </>
                    )}
                  </td>
                  <td>
                    {l.delta_total !== 0 && t("admin.ledger.deltaTotal", { n: l.delta_total > 0 ? `+${l.delta_total}` : l.delta_total })}
                    {l.delta_total !== 0 && l.delta_used !== 0 && " · "}
                    {l.delta_used !== 0 && t("admin.ledger.deltaUsed", { n: l.delta_used })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

      </section>

      <section>
        <h2>{t("admin.access.title")}</h2>
        {ents.results.length === 0 && <p className="muted">{t("admin.access.empty")}</p>}
        <ul>
          {ents.results.map((e) => (
            <li key={e.podcast_id} className="row">
              <span>
                {title.get(e.podcast_id) ?? e.podcast_id} <span className="muted">{numbers.get(e.podcast_id)}</span>{" "}
                <small className="badge">{t(`admin.source.${e.source}`)}</small>
              </span>
              {e.source === "gift" && (
                <form action={revokeGift.bind(null, id, e.podcast_id)}>
                  <button type="submit" className="link">
                    {t("admin.gift.revoke")}
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>

        <form action={giftPodcast.bind(null, id)} className="row">
          <select name="podcastId" required defaultValue="">
            <option value="" disabled>
              {t("admin.gift.choosePodcast")}
            </option>
            {podcasts
              .filter((p) => !owned.has(p._id))
              .map((p) => (
                <option key={p._id} value={p._id}>
                  {pick(p.title) ?? p._id}
                </option>
              ))}
          </select>
          <button type="submit">{t("admin.gift.podcastSubmit")}</button>
        </form>
      </section>
    </>
  );
}
