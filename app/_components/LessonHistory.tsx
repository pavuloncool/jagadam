import Link from "next/link";
import type { ReactNode } from "react";
import { formatDateTime } from "@/lib/format";
import { formatMeeting } from "@/lib/lessons";
import { outcomeKey, type HistoryRow } from "@/lib/lessonHistory";
import type { T } from "@/lib/sanity";

/**
 * Historia lekcji: wiersz = jedna rezerwacja (data i godzina, podcast, wynik), pod nią zdarzenia z czasem i autorem.
 * `student`: link „Zgłoś problem z tą lekcją” w oknie zgłoszenia; `admin`: link do zgłoszenia w panelu.
 */
export default function LessonHistory({
  rows,
  t,
  mode,
  extra,
}: {
  rows: HistoryRow[];
  t: T;
  mode: "student" | "admin";
  extra?: (r: HistoryRow) => ReactNode;
}) {
  if (rows.length === 0) return <p className="muted">{t("history.empty")}</p>;
  const events = (r: HistoryRow) => (
    <ul>
      <li className="muted">
        {t("history.event.booked")} · {formatDateTime(r.created_at)}
      </li>
      {r.events.map((e) => (
        <li key={e.id} className="muted">
          {t(`history.event.${e.kind === "tutor_cancelled" && e.note === "tutor_absent" ? "tutor_absent" : e.kind}`)} · {formatDateTime(e.created_at)} · {t(`history.actor.${e.actor}`)}
        </li>
      ))}
    </ul>
  );
  return (
    <ul>
      {rows.map((r) => (
        <li key={r.id} id={`lekcja-${r.id}`}>
          <strong>{formatMeeting(r.meeting1_at)}</strong>
          {r.podcast && <> · {r.podcast}</>} · {t(`history.status.${outcomeKey(r)}`)}
          {mode === "admin" && <small className="muted"> · #{r.id}</small>}
          {mode === "admin" ? (
            events(r)
          ) : (
            // U kursanta dziennik zdarzeń jest schowany: wystarczy wiersz z wynikiem (audyt UI 1.4b).
            <details>
              <summary>{t("history.details")}</summary>
              {events(r)}
            </details>
          )}
          {r.claim && (
            <small>
              {t("history.reported", { status: t(`account.claims.status.${r.claim.status}`) })}
              {mode === "admin" && (
                <>
                  {" "}
                  <Link href={`/admin/zgloszenia#zgloszenie-${r.claim.id}`}>{t("history.claimLink")}</Link>
                </>
              )}
            </small>
          )}
          {extra?.(r)}
          {mode === "student" && r.reportUntil && (
            <small>
              <Link href={`/konto/zgloszenie/${r.id}`}>{t("history.report", { until: formatDateTime(r.reportUntil) })}</Link>
            </small>
          )}
        </li>
      ))}
    </ul>
  );
}
