import { waitUntil } from "cloudflare:workers";
import { getAuth } from "@/lib/auth";
import { getBooking, notifyAdmin, notifyStudent, poolWindowEnd, rescheduleWindowEnd, syncSoon } from "@/lib/bookings";
import { bookFromPool, CalendarUnavailable, freeSlots, moveBooking } from "@/lib/calendar";
import { formatMeeting } from "@/lib/lessons";
import { ownsPodcast } from "@/lib/ownedPodcasts";
import { eligibleGrants } from "@/lib/lessonScope";

/**
 * Rezerwacja z „Moje konto” (lekcja z salda), zmiana terminu (bez limitu, najpóźniej 12 h przed lekcją) albo nowy
 * termin po odwołaniu przez lektora. Termin sprawdzany od nowa (grafik, Google, wyjątki, rezerwacje); zapis w SQL
 * bez wyścigów (lib/calendar.ts). Od Etapu 11 umówione od razu: kursant dostaje potwierdzenie, lektor informację.
 */
export async function POST(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return Response.redirect(new URL("/logowanie?next=%2Fkonto%2Ftermin", request.url), 303);
  const form = await request.formData();
  const start = Number(form.get("slot"));
  const rescheduleId = Number(form.get("reschedule")) || null;
  const userId = session.user.id;
  const back = (path: string) => Response.redirect(new URL(path, request.url), 303);
  // Po błędzie wracamy na wybór terminu z tym samym podcastem (albo tą samą zmianą terminu).
  const retry = (error: string) =>
    back(`/konto/termin?${rescheduleId ? `zmiana=${rescheduleId}&` : podcastId ? `podcast=${encodeURIComponent(podcastId)}&` : ""}error=${error}`);
  const log = (e: unknown) => console.error("[bookings]", e);

  const booking = rescheduleId ? await getBooking(rescheduleId) : null;
  if (rescheduleId && (!booking || booking.user_id !== userId)) return back("/konto#lekcje");
  // Nowa rezerwacja z salda: podcast z konta, którego dotyczy lekcja (zmiana terminu zostawia podcast).
  const podcastId = String(form.get("podcast") ?? "");
  if (!booking && !(podcastId && (await ownsPodcast(userId, podcastId)))) return retry("account.booking.errPodcast");
  if (!booking && (await eligibleGrants(userId, podcastId)).length === 0) return retry("account.booking.errNoLesson");
  const until = booking ? await rescheduleWindowEnd(userId, booking) : await poolWindowEnd(userId, podcastId);
  try {
    const free = await freeSlots(until, { excludeIds: rescheduleId ? [rescheduleId] : [] });
    if (!free.some((s) => s.start === start)) return retry("account.booking.errTaken");
  } catch (e) {
    if (e instanceof CalendarUnavailable) return retry("account.booking.errCalendar");
    throw e;
  }

  if (booking) {
    // Zmiana terminu: tylko ≥ 12 h przed lekcją (sprawdza SQL); po odwołaniu przez lektora bez tego warunku.
    if (!(await moveBooking(userId, booking.id, start))) {
      return retry(booking.status === "scheduled" ? "account.booking.errReschedule" : "account.booking.errTaken");
    }
    const updated = await getBooking(booking.id);
    syncSoon();
    if (updated) {
      const from = booking.status === "tutor_cancelled" ? "" : formatMeeting(booking.meeting1_at);
      waitUntil(notifyAdmin("admin.bookingMoved", updated, { from: from || "—" }).catch(log));
      waitUntil(notifyStudent("booking.confirmed", updated, { date: formatMeeting(updated.meeting1_at) }).catch(log));
    }
    return back("/konto?ok=account.booking.moved#lekcje");
  }
  const id = await bookFromPool(userId, start, podcastId);
  if (!id) return retry("account.booking.errTaken");
  syncSoon();
  const row = await getBooking(id);
  if (row) {
    waitUntil(notifyAdmin("admin.bookingBooked", row).catch(log));
    waitUntil(notifyStudent("booking.confirmed", row, { date: formatMeeting(row.meeting1_at) }).catch(log));
  }
  return back("/konto?ok=account.booking.booked#lekcje");
}
