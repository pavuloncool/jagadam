import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarUnavailable, freeSlots, groupByDay, type Slot } from "@/lib/calendar";
import { getBooking, poolWindowEnd, rescheduleWindowEnd } from "@/lib/bookings";
import { formatDate } from "@/lib/format";
import { formatMeeting, getLessonState } from "@/lib/lessons";
import { messageKey } from "@/lib/messages";
import { getT } from "@/lib/sanity";
import { getSession } from "@/lib/session";

/**
 * Wybór terminu lekcji z kalendarza: umówienie lekcji z puli (prezent, oferta, lekcja zwolniona anulowaniem)
 * albo zmiana terminu (`?zmiana=<id>`: ≥ 24 h przed, raz na lekcję). Oba czekają na akceptację lektora.
 */
export default async function BookPage({ searchParams }: { searchParams: Promise<{ zmiana?: string; error?: string }> }) {
  const session = await getSession();
  const sp = await searchParams;
  if (!session) redirect(`/logowanie?next=${encodeURIComponent(`/konto/termin${sp.zmiana ? `?zmiana=${sp.zmiana}` : ""}`)}`);
  const userId = session.user.id;
  const t = await getT();
  const error = messageKey(sp.error, ["account.booking."]);
  const rescheduleId = Number(sp.zmiana) || null;

  let until = 0;
  let current: string | null = null;
  if (rescheduleId) {
    const b = await getBooking(rescheduleId);
    if (!b || b.user_id !== userId || b.status !== "scheduled" || b.reschedule_count > 0 || b.reschedule_ts) {
      redirect("/konto?error=account.booking.errReschedule#lekcje");
    }
    current = b.meeting1_at;
    until = await rescheduleWindowEnd(userId, b);
  } else {
    const state = await getLessonState(userId);
    if (state.free <= 0) redirect("/konto#lekcje");
    until = await poolWindowEnd(userId);
  }

  let slots: Slot[] = [];
  let calendarError = false;
  try {
    slots = until ? await freeSlots(until, { excludeIds: rescheduleId ? [rescheduleId] : [] }) : [];
  } catch (e) {
    if (!(e instanceof CalendarUnavailable)) throw e;
    calendarError = true;
  }

  return (
    <main>
      <p>
        <Link href="/konto#lekcje">{t("refer.back")}</Link>
      </p>
      <h1>{t(rescheduleId ? "account.booking.rescheduleTitle" : "account.booking.title")}</h1>
      {current && <p>{t("account.booking.current", { date: formatMeeting(current) })}</p>}
      {until > 0 && <p className="muted">{t("account.booking.window", { date: formatDate(until) })}</p>}
      <p className="muted">{t("account.booking.approvalNote")}</p>
      {error && (
        <p className="error" role="alert">
          {t(error)}
        </p>
      )}
      {calendarError ? (
        <p className="error" role="alert">
          {t("purchase.errCalendar")}
        </p>
      ) : slots.length === 0 ? (
        <p className="notice">{t("account.booking.noSlots")}</p>
      ) : (
        <form method="post" action="/api/lessons/book" className="form">
          {rescheduleId && <input type="hidden" name="reschedule" value={rescheduleId} />}
          {groupByDay(slots).map(([day, daySlots]) => (
            <fieldset key={day}>
              <legend>{formatDate(daySlots[0].start)}</legend>
              <div className="row">
                {daySlots.map((s) => (
                  <label key={s.start} className="check">
                    <input type="radio" name="slot" value={s.start} required />
                    <span>{s.time}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <button type="submit">{t(rescheduleId ? "account.booking.rescheduleSubmit" : "account.booking.submit")}</button>
        </form>
      )}
    </main>
  );
}
