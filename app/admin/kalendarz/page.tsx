import { env } from "cloudflare:workers";
import Link from "next/link";
import { calendarStatus, getExceptions, getRules, getSettings } from "@/lib/calendar";
import { formatDateTime } from "@/lib/format";
import { formatMeeting } from "@/lib/lessons";
import { messageKey } from "@/lib/messages";
import { podcastLabels } from "@/lib/ownedPodcasts";
import { getT } from "@/lib/sanity";
import { minToHm, toWarsaw } from "@/lib/tz";
import ConfirmBox from "@/app/_components/ConfirmBox";
import { addException, addRule, complete, deleteException, deleteRule, noShow, saveSettings, tutorCancel } from "./actions";
import { scheduleLesson } from "../uzytkownicy/[id]/actions";

type Row = {
  id: number;
  user_id: string;
  name: string;
  meeting1_at: string;
  start_ts: number;
  purchase_id: number | null;
  status: string;
  cancel_reason: string | null;
  tutor_cancelled_at: number | null;
  podcast_id: string | null;
};

/**
 * Kalendarz (Etap 11): najbliższe lekcje z akcjami („Odwołaj”, „Lektor nieobecny”, „Nieobecność kursanta”),
 * lekcje odwołane przez lektora czekające na wybór kursanta, grafik, wyjątki, ustawienia. Akceptacji nie ma:
 * terminy z kalendarza są umówione od razu.
 */
export default async function AdminCalendar({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string; pobierz?: string; odwolaj?: string; nieobecny?: string; nieobecnosc?: string; zmien?: string; termin?: string }>;
}) {
  const sp = await searchParams;
  const ok = messageKey(sp.ok, ["admin.calendar.", "admin.schedule.", "admin.lessons."]);
  const error = messageKey(sp.error, ["admin.calendar.", "admin.refund.", "admin.schedule.", "admin.lessons."]);
  const [t, settings, rules, exceptions, status, rows] = await Promise.all([
    getT(),
    getSettings(),
    getRules(),
    getExceptions(),
    calendarStatus({ fresh: sp.pobierz === "1" }),
    env.DB.prepare(
      `SELECT r.id, r.user_id, u.name, r.meeting1_at, r.start_ts, r.purchase_id, r.status, r.cancel_reason,
              r.tutor_cancelled_at, r.podcast_id
       FROM lesson_requests r JOIN users u ON u.id = r.user_id
       WHERE (r.status IN ('pending', 'scheduled') AND r.start_ts > unixepoch() - 86400) OR r.status = 'tutor_cancelled'
       ORDER BY r.start_ts`,
    ).all<Row>(),
  ]);
  const now = Math.floor(Date.now() / 1000);
  // Którego podcastu dotyczy lekcja: „P-007 · Tytuł” („—” w starych rezerwacjach bez podcastu).
  const labels = await podcastLabels(rows.results.map((r) => r.podcast_id));
  const podcast = (r: Pick<Row, "podcast_id">) => (r.podcast_id ? (labels.get(r.podcast_id) ?? r.podcast_id) : "—");
  const waiting = rows.results.filter((x) => x.status === "tutor_cancelled");
  const upcoming = rows.results.filter((x) => x.status === "scheduled" || x.status === "pending").slice(0, 40);
  const late = Number(env.LATE_GRACE_MIN) || 10;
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
        <h2>{t("admin.calendar.upcomingTitle")}</h2>
        {upcoming.length === 0 && <p className="muted">{t("admin.calendar.upcomingEmpty")}</p>}
        <ul>
          {upcoming.map((r) => {
            const started = r.start_ts <= now;
            const confirm = (kind: "odwolaj" | "nieobecny" | "nieobecnosc" | "zmien") => Number(sp[kind]) === r.id;
            return (
              <li key={r.id}>
                {formatMeeting(r.meeting1_at)} · <Link href={`/admin/uzytkownicy/${r.user_id}#lekcje`}>{r.name}</Link> ·{" "}
                {t("admin.calendar.podcast", { podcast: podcast(r) })}
                {confirm("odwolaj") || confirm("nieobecny") ? (
                  <ConfirmBox
                    message={t(confirm("odwolaj") ? "admin.calendar.confirmTutorCancel" : "admin.calendar.confirmTutorAbsent", {
                      name: r.name,
                      date: formatMeeting(r.meeting1_at),
                    })}
                    confirmLabel={t("admin.common.confirm")}
                    cancelLabel={t("admin.common.dismiss")}
                    cancelHref="/admin/kalendarz"
                    action={tutorCancel.bind(null, r.id, confirm("odwolaj") ? "tutor" : "tutor_absent")}
                  />
                ) : confirm("zmien") && sp.termin ? (
                  <ConfirmBox
                    message={t("admin.schedule.confirmChange", {
                      name: r.name,
                      from: formatMeeting(r.meeting1_at),
                      to: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(sp.termin) ? formatMeeting(sp.termin) : sp.termin,
                    })}
                    confirmLabel={t("admin.common.confirm")}
                    cancelLabel={t("admin.common.dismiss")}
                    cancelHref="/admin/kalendarz"
                    action={scheduleLesson.bind(null, r.user_id, r.id)}
                  >
                    <input type="hidden" name="meeting1" value={sp.termin} />
                    <input type="hidden" name="from" value="kalendarz" />
                  </ConfirmBox>
                ) : confirm("zmien") ? (
                  // „Zmień termin” schowane za linkiem: pole daty dopiero po kliknięciu (audyt UI 4.3a).
                  <form method="get" action="/admin/kalendarz" className="row">
                    <input type="hidden" name="zmien" value={r.id} />
                    <label>
                      {t("admin.schedule.meeting1")}
                      <input type="datetime-local" name="termin" required defaultValue={r.meeting1_at} />
                    </label>
                    <button type="submit">{t("admin.schedule.update")}</button>
                    <Link href="/admin/kalendarz">{t("admin.common.dismiss")}</Link>
                  </form>
                ) : confirm("nieobecnosc") ? (
                  <ConfirmBox
                    message={t("admin.calendar.confirmNoShow", { name: r.name, date: formatMeeting(r.meeting1_at), late })}
                    confirmLabel={t("admin.common.confirm")}
                    cancelLabel={t("admin.common.dismiss")}
                    cancelHref="/admin/kalendarz"
                    action={noShow.bind(null, r.id)}
                  />
                ) : (
                  <>
                    {" · "}
                    {/* „Odbyta (rozlicz teraz)” widoczna zawsze, jak wcześniej w karcie kursanta (decyzja 5.12.2026). */}
                    <form action={complete.bind(null, r.id)} style={{ display: "inline" }}>
                      <button type="submit" className="link">
                        {t("admin.schedule.complete")}
                      </button>
                    </form>
                    {" · "}
                    {started ? (
                      <>
                        <Link href={`/admin/kalendarz?nieobecnosc=${r.id}`}>{t("admin.calendar.noShow")}</Link>
                        {" · "}
                        <Link href={`/admin/kalendarz?nieobecny=${r.id}`}>{t("admin.calendar.tutorAbsent")}</Link>
                      </>
                    ) : (
                      <>
                        <Link href={`/admin/kalendarz?zmien=${r.id}`}>{t("admin.schedule.update")}</Link>
                        {" · "}
                        <Link href={`/admin/kalendarz?odwolaj=${r.id}`}>{t("admin.calendar.tutorCancel")}</Link>
                      </>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {waiting.length > 0 && (
        <section>
          <h2>{t("admin.calendar.waitingTitle")}</h2>
          <p className="muted">{t("admin.calendar.waitingHint")}</p>
          <ul>
            {waiting.map((r) => (
              <li key={r.id}>
                {formatMeeting(r.meeting1_at)} · <Link href={`/admin/uzytkownicy/${r.user_id}#lekcje`}>{r.name}</Link> ·{" "}
                {t("admin.calendar.podcast", { podcast: podcast(r) })} · {t(`admin.calendar.reason.${r.cancel_reason ?? "tutor"}`)}
                {r.tutor_cancelled_at && <small className="muted"> · {formatDateTime(r.tutor_cancelled_at)}</small>}
              </li>
            ))}
          </ul>
        </section>
      )}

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
