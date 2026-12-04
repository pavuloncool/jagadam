import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarUnavailable, freeSlots, getRules, type Slot } from "@/lib/calendar";
import SlotWeek from "../../_components/SlotWeek";
import ConfirmBox from "@/app/_components/ConfirmBox";
import { getBooking, poolWindowEnd, rescheduleWindowEnd } from "@/lib/bookings";
import { CANCEL_NOTICE_SEC } from "@/lib/lessonStatus";
import { formatDate } from "@/lib/format";
import { formatMeeting, getLessonState } from "@/lib/lessons";
import { messageKey } from "@/lib/messages";
import { listOwnedPodcasts, type OwnedPodcast } from "@/lib/ownedPodcasts";
import { bookablePodcasts } from "@/lib/lessonScope";
import { getT } from "@/lib/sanity";
import { getSession } from "@/lib/session";

/**
 * Wybór terminu lekcji z kalendarza: umówienie lekcji z salda (prezent, oferta, pakiet, lekcja zwolniona anulowaniem),
 * zmiana terminu (`?zmiana=<id>`: ≥ 12 h przed, bez limitu) albo nowy termin po odwołaniu przez lektora.
 * Od Etapu 11 bez akceptacji lektora: termin jest umówiony od razu.
 */
export default async function BookPage({ searchParams }: { searchParams: Promise<{ zmiana?: string; error?: string; tydzien?: string; slot?: string; podcast?: string }> }) {
  const session = await getSession();
  const sp = await searchParams;
  // Podcast wybrany z karty podcastu („Umów lekcję”); tylko przy nowej rezerwacji.
  const wanted = !sp.zmiana && sp.podcast ? sp.podcast : null;
  const keep = sp.zmiana ? `zmiana=${sp.zmiana}` : wanted ? `podcast=${encodeURIComponent(wanted)}` : "";
  if (!session) redirect(`/logowanie?next=${encodeURIComponent(`/konto/termin${keep ? `?${keep}` : ""}`)}`);
  const userId = session.user.id;
  const [t, rules] = await Promise.all([getT(), getRules()]);
  const workdays = new Set(rules.map((r) => r.weekday));
  const error = messageKey(sp.error, ["account.booking."]);
  const rescheduleId = Number(sp.zmiana) || null;

  let until = 0;
  let current: string | null = null;
  let tutorCancelled = false;
  // Lekcja z puli zawsze dotyczy podcastu z konta (kupionego albo z prezentu, nie demo).
  let owned: OwnedPodcast[] = [];
  if (rescheduleId) {
    const b = await getBooking(rescheduleId);
    const ok =
      b && b.user_id === userId &&
      (b.status === "tutor_cancelled" || (b.status === "scheduled" && b.start_ts - Date.now() / 1000 >= CANCEL_NOTICE_SEC));
    if (!ok) redirect("/konto?error=account.booking.errReschedule#lekcje");
    tutorCancelled = b.status === "tutor_cancelled";
    current = b.meeting1_at;
    until = await rescheduleWindowEnd(userId, b);
  } else {
    const state = await getLessonState(userId);
    if (state.free <= 0) redirect("/konto#lekcje");
    const all = await listOwnedPodcasts(userId);
    // Podcast, do którego mamy pasującą wolną lekcję (lekcja z zamówienia specjalnego tylko do jego podcastów).
    const fits = await bookablePodcasts(userId, all.map((p) => p.id));
    owned = all.filter((p) => fits.has(p.id));
    if (owned.length === 0) {
      return (
        <main>
          <p>
            <Link href="/konto#lekcje">{t("refer.back")}</Link>
          </p>
          <h1>{t("account.booking.title")}</h1>
          <p className="notice">{t("account.booking.errNoPodcast")}</p>
          <p>
            <Link href="/podcasty">{t("account.browse")}</Link>
          </p>
        </main>
      );
    }
    until = (await Promise.all(owned.map((p) => poolWindowEnd(userId, p.id)))).reduce((m, x) => Math.max(m, x), 0);
  }

  let slots: Slot[] = [];
  let calendarError = false;
  try {
    slots = until ? await freeSlots(until, { excludeIds: rescheduleId ? [rescheduleId] : [] }) : [];
  } catch (e) {
    if (!(e instanceof CalendarUnavailable)) throw e;
    calendarError = true;
  }

  // Wybrany nowy termin (krok potwierdzenia zmiany) – tylko spośród wolnych.
  const chosen = sp.slot ? slots.find((x) => x.start === Number(sp.slot)) : undefined;

  return (
    <main>
      <p>
        <Link href="/konto#lekcje">{t("refer.back")}</Link>
      </p>
      <h1>{t(rescheduleId ? "account.booking.rescheduleTitle" : "account.booking.title")}</h1>
      {current && <p>{t(tutorCancelled ? "account.booking.cancelledByTutor" : "account.booking.current", { date: formatMeeting(current) })}</p>}
      {until > 0 && <p className="muted">{t("account.booking.window", { date: formatDate(until) })}</p>}
      <p className="muted">{t("account.booking.rulesNote")}</p>
      {error && (
        <p className="error" role="alert">
          {t(error)}
        </p>
      )}
      {rescheduleId && current && chosen ? (
        // Potwierdzenie zmiany terminu (stary termin zwalnia się od razu).
        <ConfirmBox
          message={t("account.booking.confirmReschedule", { from: formatMeeting(current), to: formatMeeting(chosen.local) })}
          confirmLabel={t("common.confirm")}
          cancelLabel={t("common.dismiss")}
          cancelHref="/konto#lekcje"
          action="/api/lessons/book"
        >
          <input type="hidden" name="reschedule" value={rescheduleId} />
          <input type="hidden" name="slot" value={chosen.start} />
        </ConfirmBox>
      ) : calendarError ? (
        <p className="error" role="alert">
          {t("purchase.errCalendar")}
        </p>
      ) : slots.length === 0 ? (
        <p className="notice">{t("account.booking.noSlots")}</p>
      ) : (
        <form
          method={rescheduleId ? "get" : "post"}
          action={rescheduleId ? "/konto/termin" : "/api/lessons/book"}
          className="form"
        >
          {rescheduleId && <input type="hidden" name="zmiana" value={rescheduleId} />}
          {!rescheduleId && (
            <label>
              {t("account.booking.pickPodcast")}
              <select name="podcast" required defaultValue={owned.length === 1 ? owned[0].id : owned.some((p) => p.id === wanted) ? (wanted ?? "") : ""}>
                {owned.length > 1 && <option value="">—</option>}
                {owned.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.number} · {p.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <SlotWeek
            slots={slots}
            workdays={workdays}
            week={Number(sp.tydzien) || 0}
            selected={[]}
            type="radio"
            t={t}
            weekHref={(w) => `/konto/termin?${keep ? `${keep}&` : ""}tydzien=${w}`}
          />
          <button type="submit">{t(rescheduleId ? "account.booking.rescheduleSubmit" : "account.booking.submit")}</button>
        </form>
      )}
    </main>
  );
}
