import { env } from "cloudflare:workers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatDate } from "@/lib/format";
import { getPodcastNumbers } from "@/lib/podcastNumber";
import { getAllPodcasts, getT, pick } from "@/lib/sanity";
import { formatPLN } from "@/lib/stripe";
import { formatMeeting, getLessonState, type LessonRow } from "@/lib/lessons";
import {
  cancelLessonRequest,
  completeLesson,
  giftLessons,
  giftPodcast,
  refundUnusedAction,
  revokeGift,
  scheduleLesson,
  useLesson,
  verifyLevel,
} from "./actions";
import { LEVELS } from "@/lib/level";
import { quoteUnusedRefund } from "@/lib/purchases";
import { allocateGrants } from "@/lib/validity";

/** Formularz terminu: dwa spotkania jednej lekcji (50' + 30'), czas lokalny. */
function ScheduleForm({ userId, row, t }: { userId: string; row: LessonRow | null; t: (k: string) => string }) {
  return (
    <form action={scheduleLesson.bind(null, userId, row?.id ?? null)} className="row">
      <label>
        {t("admin.schedule.meeting1")}
        <input type="datetime-local" name="meeting1" required defaultValue={row?.meeting1_at ?? undefined} />
      </label>
      <label>
        {t("admin.schedule.meeting2")}
        <input type="datetime-local" name="meeting2" defaultValue={row?.meeting2_at ?? undefined} />
      </label>
      <button type="submit">{t(row?.status === "scheduled" ? "admin.schedule.update" : "admin.schedule.submit")}</button>
    </form>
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

export default async function AdminUser({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { id } = await params;
  const { error, ok } = await searchParams;
  const user = await env.DB.prepare(
    `SELECT id, name, email, emailVerified, role, marketingConsent, termsVersionAccepted, privacyVersionAccepted,
            createdAt, lastLoginAt, level, levelDeclaredAt, levelVerifiedAt FROM users WHERE id = ?`,
  )
    .bind(id)
    .first<User>();
  if (!user) notFound();

  const [t, podcasts, ents, balance, purchases, ledger, lessons, grants] = await Promise.all([
    getT(),
    getAllPodcasts(),
    env.DB.prepare("SELECT podcast_id, source, created_at FROM entitlements WHERE user_id = ? ORDER BY created_at")
      .bind(id)
      .all<{ podcast_id: string; source: string; created_at: number }>(),
    env.DB.prepare("SELECT lessons_total, lessons_used FROM lesson_balance WHERE user_id = ?")
      .bind(id)
      .first<{ lessons_total: number; lessons_used: number }>(),
    env.DB.prepare(
      `SELECT p.id, p.product_type, p.amount_pln, p.status, p.created_at, p.base_purchase_id, p.lessons_granted,
              p.refunded_amount, p.dispute_status, k.picks_total, k.picks_used, k.expires_at AS picks_expires
       FROM purchases p LEFT JOIN podcast_picks k ON k.purchase_id = p.id
       WHERE p.user_id = ? ORDER BY p.created_at DESC`,
    )
      .bind(id)
      .all<{
        id: number;
        product_type: string;
        amount_pln: number;
        status: string;
        created_at: number;
        base_purchase_id: number | null;
        lessons_granted: number;
        picks_total: number | null;
        picks_used: number | null;
        refunded_amount: number;
        dispute_status: string | null;
        picks_expires: number | null;
      }>(),
    env.DB.prepare(
      `SELECT l.id, l.kind, l.delta_total, l.delta_used, l.created_at, l.purchase_id,
              p.product_type, r.code, u.name AS referee
       FROM lesson_ledger l
       LEFT JOIN purchases p ON p.id = l.purchase_id
       LEFT JOIN referral_rewards r ON r.id = l.reward_id
       LEFT JOIN users u ON u.id = r.referee_id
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
        product_type: string | null;
        code: string | null;
        referee: string | null;
      }>(),
    getLessonState(id),
    allocateGrants(env.DB, id),
  ]);
  // Wycena „Zwrot za niewykorzystane” dla zakupów, przy których to możliwe.
  const quotes = new Map(
    (await Promise.all(purchases.results.map((p) => quoteUnusedRefund(id, p.id)))).flatMap((q) => (q ? [[q.purchaseId, q]] : [])),
  );
  const title = new Map(podcasts.map((p) => [p._id, pick(p.title) ?? p._id]));
  const numbers = await getPodcastNumbers(ents.results.map((e) => e.podcast_id));
  const owned = new Set(ents.results.map((e) => e.podcast_id));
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
            <ScheduleForm userId={id} row={r} t={t} />
            <form action={cancelLessonRequest.bind(null, id, r.id)}>
              <button type="submit" className="link">{t("admin.schedule.cancelRequest")}</button>
            </form>
          </article>
        ))}
        {lessons.scheduled.map((r) => (
          <article key={r.id} className="card">
            <p>
              <strong>{t("admin.schedule.scheduled")}</strong> {formatMeeting(r.meeting1_at ?? "")} (50 min) ·{" "}
              {r.meeting2_at ? `${formatMeeting(r.meeting2_at)} (30 min)` : t("admin.schedule.meeting2Missing")}
            </p>
            {r.message && <p className="muted">{r.message}</p>}
            <ScheduleForm userId={id} row={r} t={t} />
            <div className="row">
              <form action={completeLesson.bind(null, id, r.id)}>
                <button type="submit">{t("admin.schedule.complete")}</button>
              </form>
              <form action={cancelLessonRequest.bind(null, id, r.id)}>
                <button type="submit" className="link">{t("admin.schedule.cancelScheduled")}</button>
              </form>
            </div>
          </article>
        ))}
        {total - used - lessons.scheduled.length > 0 && (
          <>
            <h3>{t("admin.schedule.newTitle")}</h3>
            <ScheduleForm userId={id} row={null} t={t} />
          </>
        )}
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
                    {p.picks_total !== null &&
                      ` · ${t("admin.purchases.picks", { used: p.picks_used ?? 0, total: p.picks_total })}`}
                    {p.base_purchase_id !== null && ` · ${t("admin.purchases.base", { id: p.base_purchase_id })}`}
                    {p.picks_expires !== null && ` · ${t("admin.purchases.picksUntil", { date: formatDate(p.picks_expires) })}`}
                    {p.refunded_amount > 0 && ` · ${t("admin.purchases.refunded", { amount: formatPLN(p.refunded_amount) })}`}
                    {p.dispute_status && (
                      <strong className="error"> · {t(`admin.dispute.${p.dispute_status === "open" || p.dispute_status === "won" || p.dispute_status === "lost" ? p.dispute_status : "other"}`)}</strong>
                    )}
                    {quotes.has(p.id) && (
                      <form action={refundUnusedAction.bind(null, id, p.id)} className="row">
                        <label className="check">
                          <input type="checkbox" name="confirm" required />
                          <span>{t("admin.refund.confirm")}</span>
                        </label>
                        <button type="submit" className="link">
                          {t("admin.refund.unused", {
                            amount: formatPLN(quotes.get(p.id)!.amount),
                            lessons: quotes.get(p.id)!.lessons,
                            picks: quotes.get(p.id)!.picks,
                          })}
                        </button>
                      </form>
                    )}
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
                date: formatDate(g.expires_at),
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
                  <td>{formatDate(l.created_at)}</td>
                  <td>
                    {t(`admin.ledger.kind.${l.kind}`)}
                    {l.product_type && ` · ${t(`admin.product.${l.product_type}`)} (#${l.purchase_id})`}
                    {l.code && ` · ${l.code}${l.referee ? ` (${t("admin.ledger.referee", { name: l.referee })})` : ""}`}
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
