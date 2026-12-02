import { env } from "cloudflare:workers";
import Link from "next/link";
import { calendarStatus, getExceptions, getRules, getSettings } from "@/lib/calendar";
import { formatDateTime } from "@/lib/format";
import { formatMeeting } from "@/lib/lessons";
import { messageKey } from "@/lib/messages";
import { podcastLabels } from "@/lib/ownedPodcasts";
import { getT } from "@/lib/sanity";
import { formatPLN } from "@/lib/stripe";
import { minToHm, toWarsaw } from "@/lib/tz";
import ConfirmBox from "@/app/_components/ConfirmBox";
import {
  accept,
  addException,
  addRule,
  deleteException,
  deleteRule,
  noShow,
  reject,
  reschedule,
  saveSettings,
} from "./actions";

type Row = {
  id: number;
  user_id: string;
  name: string;
  meeting1_at: string;
  start_ts: number;
  draft_id: number | null;
  purchase_id: number | null;
  product_type: string | null;
  approval_deadline: number | null;
  reschedule_to: string | null;
  podcast_id: string | null;
};

/** Kalendarz: rezerwacje do akceptacji (24 h), prośby o zmianę terminu, najbliższe lekcje, grafik, wyjątki, ustawienia. */
export default async function AdminCalendar({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string; pobierz?: string; odrzuc?: string; nieobecnosc?: string }>;
}) {
  const sp = await searchParams;
  const ok = messageKey(sp.ok, ["admin.calendar."]);
  const error = messageKey(sp.error, ["admin.calendar.", "admin.refund."]);
  const [t, settings, rules, exceptions, status, rows, timeouts] = await Promise.all([
    getT(),
    getSettings(),
    getRules(),
    getExceptions(),
    calendarStatus({ fresh: sp.pobierz === "1" }),
    env.DB.prepare(
      `SELECT r.id, r.user_id, u.name, r.meeting1_at, r.start_ts, r.draft_id, r.purchase_id, p.product_type,
              r.approval_deadline, r.reschedule_to, r.status, r.podcast_id
       FROM lesson_requests r JOIN users u ON u.id = r.user_id LEFT JOIN purchases p ON p.id = r.purchase_id
       WHERE r.status IN ('pending', 'scheduled') AND r.start_ts > unixepoch() - 86400
       ORDER BY r.start_ts`,
    ).all<Row & { status: string }>(),
    // Rezerwacje bez decyzji w 24 h z ostatnich 14 dni (cron zwrócił zakup albo lekcja wróciła do puli).
    env.DB.prepare(
      `SELECT r.id, r.user_id, u.name, r.meeting1_at, r.draft_id, r.purchase_id, r.podcast_id, r.decided_at,
              (SELECT SUM(f.amount) FROM purchase_refunds f WHERE f.purchase_id = r.purchase_id AND f.kind = 'full') AS refunded
       FROM lesson_requests r JOIN users u ON u.id = r.user_id
       WHERE r.cancel_reason = 'timeout' AND r.decided_at > unixepoch() - 14 * 86400
       ORDER BY r.decided_at DESC, r.start_ts`,
    ).all<{
      id: number;
      user_id: string;
      name: string;
      meeting1_at: string;
      draft_id: number | null;
      purchase_id: number | null;
      podcast_id: string | null;
      decided_at: number;
      refunded: number | null;
    }>(),
  ]);
  const now = Math.floor(Date.now() / 1000);
  // Którego podcastu dotyczy lekcja: „P-007 · Tytuł” („—” w starych rezerwacjach bez podcastu).
  const labels = await podcastLabels([...rows.results, ...timeouts.results].map((r) => r.podcast_id));
  const podcast = (r: Pick<Row, "podcast_id">) => (r.podcast_id ? (labels.get(r.podcast_id) ?? r.podcast_id) : "—");
  // Rezerwacje z jednego zakupu decydujemy razem (akceptacja/odrzucenie całego zakupu).
  const pending = new Map<string, (Row & { status: string })[]>();
  for (const r of rows.results.filter((x) => x.status === "pending")) {
    const key = r.draft_id ? `d${r.draft_id}` : `r${r.id}`;
    pending.set(key, [...(pending.get(key) ?? []), r]);
  }
  const timedOut = new Map<string, typeof timeouts.results>();
  for (const r of timeouts.results) {
    const key = r.draft_id ? `d${r.draft_id}` : `r${r.id}`;
    timedOut.set(key, [...(timedOut.get(key) ?? []), r]);
  }
  const reschedules = rows.results.filter((x) => x.status === "scheduled" && x.reschedule_to);
  const upcoming = rows.results.filter((x) => x.status === "scheduled").slice(0, 40);
  const left = (deadline: number | null) => {
    const s = Math.max(0, (deadline ?? now) - now);
    return t("admin.calendar.timeLeft", { h: Math.floor(s / 3600), m: Math.floor((s % 3600) / 60) });
  };
  const weekdays = [1, 2, 3, 4, 5, 6, 7];

  return (
    <>
      <h1>{t("admin.calendar.title")}</h1>
      <p className={status.status === "ok" ? "muted" : "error"}>
        {t(`admin.calendar.ics.${status.status}`)}
        {status.reason && <small className="muted"> ({status.reason})</small>}
      </p>
      {status.sources.length > 1 && (
        <ul>
          {status.sources.map((s) => (
            <li key={s.n} className={s.status === "ok" ? "muted" : "error"}>
              {s.status === "ok"
                ? t("admin.calendar.icsSourceOk", { n: s.n, events: s.events ?? 0, date: formatDateTime(s.fetchedAt ?? now) })
                : t("admin.calendar.icsSourceError", { n: s.n })}
            </li>
          ))}
        </ul>
      )}
      {status.status === "ok" && (
        <details>
          <summary>
            {t("admin.calendar.googleSummary", {
              date: formatDateTime(status.fetchedAt ?? now),
              events: status.events ?? 0,
              n: status.busy?.length ?? 0,
            })}
          </summary>
          <ul>
            {(status.busy ?? []).map((b) => {
              const a = toWarsaw(b.start);
              const z = toWarsaw(b.end);
              return (
                <li key={`${b.start}-${b.end}`}>
                  {formatDateTime(b.start)} – {a.date === z.date ? z.time : formatDateTime(b.end)}
                </li>
              );
            })}
          </ul>
          <p>
            <Link href="/admin/kalendarz?pobierz=1">{t("admin.calendar.googleRefresh")}</Link>
          </p>
          <p className="muted">{t("admin.calendar.googleHint")}</p>
        </details>
      )}
      {ok && <p className="notice">{t(ok)}</p>}
      {error && (
        <p className="error" role="alert">
          {t(error)}
        </p>
      )}

      <section>
        <h2>{t("admin.calendar.pendingTitle")}</h2>
        {pending.size === 0 && <p className="muted">{t("admin.calendar.pendingEmpty")}</p>}
        {[...pending.values()].map((group) => {
          const first = group[0];
          return (
            <article key={first.id} className="card">
              <p>
                <Link href={`/admin/uzytkownicy/${first.user_id}#lekcje`}>{first.name}</Link>
                {first.product_type && ` · ${t(`admin.product.${first.product_type}`)}`} ·{" "}
                <strong>{left(first.approval_deadline)}</strong>
              </p>
              <ul>
                {group.map((r) => (
                  <li key={r.id}>
                    {formatMeeting(r.meeting1_at)} · {t("admin.calendar.podcast", { podcast: podcast(r) })}
                  </li>
                ))}
              </ul>
              <p className="muted">
                {t(first.draft_id ? "admin.calendar.rejectRefundHint" : "admin.calendar.rejectPoolHint", {
                  date: formatDateTime(first.approval_deadline ?? now),
                })}
              </p>
              {Number(sp.odrzuc) === first.id && (
                <ConfirmBox
                  message={t(first.draft_id ? "admin.calendar.confirmRejectRefund" : "admin.calendar.confirmRejectPool", {
                    name: first.name,
                    dates: group.map((r) => `${formatMeeting(r.meeting1_at)} (${podcast(r)})`).join(", "),
                  })}
                  confirmLabel={t("admin.common.confirm")}
                  cancelLabel={t("admin.common.dismiss")}
                  cancelHref="/admin/kalendarz"
                  action={reject.bind(null, first.id)}
                >
                  <input type="hidden" name="confirm" value="on" />
                </ConfirmBox>
              )}
              <div className="row">
                <form action={accept.bind(null, first.id)}>
                  <button type="submit">{t("admin.calendar.accept")}</button>
                </form>
                <Link className="button" href={`/admin/kalendarz?odrzuc=${first.id}`}>
                  {t("admin.calendar.reject")}
                </Link>
              </div>
            </article>
          );
        })}
      </section>

      {timedOut.size > 0 && (
        <section>
          <h2>{t("admin.calendar.timeoutTitle")}</h2>
          {[...timedOut.values()].map((group) => {
            const first = group[0];
            return (
              <article key={first.id} className="card">
                <p>
                  {first.draft_id
                    ? t("admin.calendar.timeoutRefund", { suma: formatPLN(first.refunded ?? 0), kursant: first.name })
                    : t("admin.calendar.timeoutPool", { kursant: first.name })}
                </p>
                <ul>
                  {group.map((r) => (
                    <li key={r.id}>
                      {formatMeeting(r.meeting1_at)} · {t("admin.calendar.podcast", { podcast: podcast(r) })}
                    </li>
                  ))}
                </ul>
                <p className="muted">
                  {formatDateTime(first.decided_at)} ·{" "}
                  <Link href={`/admin/uzytkownicy/${first.user_id}#lekcje`}>{first.name}</Link>
                </p>
              </article>
            );
          })}
        </section>
      )}

      {reschedules.length > 0 && (
        <section>
          <h2>{t("admin.calendar.rescheduleTitle")}</h2>
          {reschedules.map((r) => (
            <article key={r.id} className="card">
              <p>
                <Link href={`/admin/uzytkownicy/${r.user_id}#lekcje`}>{r.name}</Link>:{" "}
                {t("admin.calendar.rescheduleLine", { from: formatMeeting(r.meeting1_at), to: formatMeeting(r.reschedule_to ?? "") })}
              </p>
              <p className="muted">{t("admin.calendar.podcast", { podcast: podcast(r) })}</p>
              <div className="row">
                <form action={reschedule.bind(null, r.id, true)}>
                  <button type="submit">{t("admin.calendar.accept")}</button>
                </form>
                <form action={reschedule.bind(null, r.id, false)}>
                  <button type="submit">{t("admin.calendar.rescheduleKeep")}</button>
                </form>
              </div>
            </article>
          ))}
        </section>
      )}

      <section>
        <h2>{t("admin.calendar.upcomingTitle")}</h2>
        {upcoming.length === 0 && <p className="muted">{t("admin.calendar.upcomingEmpty")}</p>}
        <ul>
          {upcoming.map((r) => (
            <li key={r.id}>
              {formatMeeting(r.meeting1_at)} · <Link href={`/admin/uzytkownicy/${r.user_id}#lekcje`}>{r.name}</Link> ·{" "}
              {t("admin.calendar.podcast", { podcast: podcast(r) })}
              {r.start_ts <= now + 3600 * 3 && r.start_ts > now - 86400 &&
                (Number(sp.nieobecnosc) === r.id ? (
                  <ConfirmBox
                    message={t("admin.calendar.confirmNoShow", { name: r.name, date: formatMeeting(r.meeting1_at) })}
                    confirmLabel={t("admin.common.confirm")}
                    cancelLabel={t("admin.common.dismiss")}
                    cancelHref="/admin/kalendarz"
                    action={noShow.bind(null, r.id)}
                  />
                ) : (
                  <>
                    {" · "}
                    <Link href={`/admin/kalendarz?nieobecnosc=${r.id}`}>{t("admin.calendar.noShow")}</Link>
                  </>
                ))}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>{t("admin.calendar.rulesTitle")}</h2>
        {rules.length === 0 && <p className="notice">{t("admin.calendar.rulesEmpty")}</p>}
        <ul>
          {rules.map((r) => (
            <li key={r.id}>
              {t(`admin.calendar.weekday.${r.weekday}`)} {minToHm(r.start_min)}–{minToHm(r.end_min)}{" "}
              <form action={deleteRule.bind(null, r.id)} className="row">
                <button type="submit" className="link">
                  {t("admin.calendar.delete")}
                </button>
              </form>
            </li>
          ))}
        </ul>
        <form action={addRule} className="row">
          <select name="weekday" required>
            {weekdays.map((d) => (
              <option key={d} value={d}>
                {t(`admin.calendar.weekday.${d}`)}
              </option>
            ))}
          </select>
          <input type="time" name="from" required step={300} />
          <input type="time" name="to" required step={300} />
          <button type="submit">{t("admin.calendar.addRule")}</button>
        </form>
      </section>

      <section>
        <h2>{t("admin.calendar.exceptionsTitle")}</h2>
        <p className="muted">{t("admin.calendar.exceptionsHint")}</p>
        <ul>
          {exceptions.map((e) => (
            <li key={e.id}>
              {formatMeeting(e.start_local)} – {formatMeeting(e.end_local)} {e.note && `· ${e.note}`}{" "}
              <form action={deleteException.bind(null, e.id)} className="row">
                <button type="submit" className="link">
                  {t("admin.calendar.delete")}
                </button>
              </form>
            </li>
          ))}
        </ul>
        <form action={addException} className="row">
          <input type="datetime-local" name="from" required />
          <input type="datetime-local" name="to" required />
          <input name="note" maxLength={200} placeholder={t("admin.calendar.exceptionNote")} />
          <button type="submit">{t("admin.calendar.addException")}</button>
        </form>
      </section>

      <section>
        <h2>{t("admin.calendar.settingsTitle")}</h2>
        <form action={saveSettings} className="form">
          <label>
            {t("admin.calendar.step")}
            <input type="number" name="step" min={5} max={120} defaultValue={settings.step_min} required />
          </label>
          <label>
            {t("admin.calendar.buffer")}
            <input type="number" name="buffer" min={0} max={180} defaultValue={settings.buffer_min} required />
          </label>
          <label>
            {t("admin.calendar.max")}
            <input type="number" name="max" min={1} max={20} defaultValue={settings.max_per_day} required />
          </label>
          <label>
            {t("admin.calendar.lead")}
            <input type="number" name="lead" min={0} max={336} defaultValue={settings.lead_hours} required />
          </label>
          <button type="submit">{t("admin.calendar.saveSettings")}</button>
        </form>
      </section>
    </>
  );
}
