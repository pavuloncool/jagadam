import { podcastLabels } from "@/lib/ownedPodcasts";
import { env } from "cloudflare:workers";
import { getSettings } from "@/lib/calendar";
import { sendTemplateEmail } from "@/lib/email";
import { deleteEvent, gcalConfigured, upsertEvent } from "@/lib/gcal";
import { buildInvite } from "@/lib/ics";
import { formatMeeting } from "@/lib/lessons";
import { DEFAULT_LOCALE, getT } from "@/lib/sanity";

/**
 * Lekcje w kalendarzach: uzgadnia stan rezerwacji z tym, co już jest w kalendarzu Google jagadam.online
 * (gcal_synced_start) i co kursant dostał w zaproszeniu .ics (ics_sent_start).
 * - umówiona (scheduled) → wydarzenie w Google i zaproszenie do kursanta; zmiana terminu → aktualizacja obu;
 * - anulowana albo przepadła → usunięcie z Google i anulowanie zaproszenia u kursanta;
 * - odbyta zostaje w kalendarzach.
 * Wołane po decyzjach (akceptacja, zmiana terminu, anulowanie, zwrot) i przez cron co 10 min, więc łapie też
 * zmiany zrobione hurtem w SQL (np. anulowanie terminów przy zwrocie). Każdy krok jest idempotentny.
 */

type Row = {
  id: number;
  status: string;
  start_ts: number;
  meeting1_at: string;
  gcal_synced_start: number | null;
  ics_sent_start: number | null;
  ics_seq: number;
  user_id: string;
  name: string;
  email: string;
  product_type: string | null;
  podcast_id: string | null;
};

const ACTIVE_OR_GONE = `(
  (r.status = 'scheduled' AND r.start_ts > unixepoch() - 86400
     AND (r.gcal_synced_start IS NOT r.start_ts OR r.ics_sent_start IS NOT r.start_ts))
  OR (r.status IN ('cancelled', 'forfeited', 'tutor_cancelled') AND (r.gcal_synced_start IS NOT NULL OR r.ics_sent_start IS NOT NULL))
)`;

export async function syncCalendars() {
  const { results } = await env.DB.prepare(
    `SELECT r.id, r.status, r.start_ts, r.meeting1_at, r.gcal_synced_start, r.ics_sent_start, r.ics_seq,
            r.user_id, u.name, u.email, p.product_type, r.podcast_id
     FROM lesson_requests r JOIN users u ON u.id = r.user_id LEFT JOIN purchases p ON p.id = r.purchase_id
     WHERE r.start_ts IS NOT NULL AND ${ACTIVE_OR_GONE}
     ORDER BY r.start_ts LIMIT 50`,
  ).all<Row>();
  if (results.length === 0) return { google: 0, invites: 0, errors: 0 };

  const [t, settings, labels] = await Promise.all([
    getT(DEFAULT_LOCALE, { preview: false }),
    getSettings(),
    podcastLabels(results.map((r) => r.podcast_id)),
  ]);
  // Którego podcastu dotyczy lekcja (w opisie wydarzenia i w zaproszeniu); „—” w starych rezerwacjach.
  const podcastOf = (r: Row) => (r.podcast_id ? (labels.get(r.podcast_id) ?? r.podcast_id) : "—");
  const L = settings.lesson_min * 60;
  const gcal = gcalConfigured();
  let google = 0;
  let invites = 0;
  let errors = 0;

  for (const r of results) {
    const active = r.status === "scheduled";
    // 1) Kalendarz Google jagadam.online (gdy skonfigurowany).
    if (gcal && (active ? r.gcal_synced_start !== r.start_ts : r.gcal_synced_start !== null)) {
      try {
        if (active) {
          await upsertEvent({
            id: r.id,
            start: r.start_ts,
            end: r.start_ts + L,
            title: t("calendar.ownerTitle", { name: r.name, podcast: podcastOf(r) }),
            description: t("calendar.ownerDescription", {
              name: r.name,
              podcast: podcastOf(r),
              email: r.email,
              url: `${env.BETTER_AUTH_URL}/admin/uzytkownicy/${r.user_id}#lekcje`,
            }),
          });
        } else {
          await deleteEvent(r.id);
        }
        await env.DB.prepare("UPDATE lesson_requests SET gcal_synced_start = ? WHERE id = ?")
          .bind(active ? r.start_ts : null, r.id)
          .run();
        google++;
      } catch (e) {
        errors++;
        console.error("[calendar-sync] Google", r.id, String(e).slice(0, 300));
      }
    }

    // 2) Zaproszenie dla kursanta: najpierw rezerwujemy wysyłkę w bazie (żeby dwa przebiegi nie wysłały dwa razy).
    if (active ? r.ics_sent_start !== r.start_ts : r.ics_sent_start !== null) {
      const claimed = await env.DB.prepare(
        `UPDATE lesson_requests SET ics_sent_start = ?, ics_seq = ics_seq + 1
         WHERE id = ? AND ics_sent_start IS ? RETURNING ics_seq`,
      )
        .bind(active ? r.start_ts : null, r.id, r.ics_sent_start)
        .first<{ ics_seq: number }>();
      if (!claimed) continue;
      try {
        const ics = buildInvite({
          uid: `lekcja-${r.id}@jagadam.online`,
          sequence: claimed.ics_seq,
          start: r.start_ts,
          end: r.start_ts + L,
          title: t("calendar.eventTitle"),
          description: t("calendar.eventDescription", { url: `${env.BETTER_AUTH_URL}/konto#lekcje`, podcast: podcastOf(r) }),
          organizer: env.CONTACT_EMAIL,
          organizerName: "Jagadam",
          attendee: r.email,
          attendeeName: r.name,
          method: active ? "REQUEST" : "CANCEL",
        });
        await sendTemplateEmail(
          active ? "booking.invite" : "booking.inviteCancel",
          r.email,
          { name: r.name, date: formatMeeting(r.meeting1_at), podcast: podcastOf(r), url: `${env.BETTER_AUTH_URL}/konto#lekcje` },
          undefined,
          undefined,
          [
            {
              filename: active ? "lekcja.ics" : "lekcja-anulowana.ics",
              content: ics,
              contentType: `text/calendar; charset=UTF-8; method=${active ? "REQUEST" : "CANCEL"}`,
            },
          ],
        );
        invites++;
      } catch (e) {
        errors++;
        console.error("[calendar-sync] zaproszenie", r.id, String(e).slice(0, 300));
        // Wysyłka się nie udała: cofamy rezerwację, żeby następny przebieg spróbował jeszcze raz.
        await env.DB.prepare("UPDATE lesson_requests SET ics_sent_start = ? WHERE id = ? AND ics_seq = ?")
          .bind(r.ics_sent_start, r.id, claimed.ics_seq)
          .run();
      }
    }
  }
  return { google, invites, errors };
}
