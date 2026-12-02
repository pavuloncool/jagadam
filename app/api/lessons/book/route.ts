import { env, waitUntil } from "cloudflare:workers";
import { getAuth } from "@/lib/auth";
import { getBooking, notifyAdmin, poolWindowEnd, rescheduleWindowEnd } from "@/lib/bookings";
import { bookFromPool, CalendarUnavailable, freeSlots, requestReschedule } from "@/lib/calendar";
import { ownsPodcast } from "@/lib/ownedPodcasts";

/**
 * Rezerwacja z „Moje konto” (lekcja z puli) albo prośba o zmianę terminu. Termin sprawdzany od nowa
 * (grafik, Google, wyjątki, rezerwacje); zapis w SQL bez wyścigów (lib/calendar.ts). Czeka na akceptację.
 */
export async function POST(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return Response.redirect(new URL("/logowanie?next=%2Fkonto%2Ftermin", request.url), 303);
  const form = await request.formData();
  const start = Number(form.get("slot"));
  const rescheduleId = Number(form.get("reschedule")) || null;
  const userId = session.user.id;
  const back = (path: string) => Response.redirect(new URL(path, request.url), 303);
  const retry = (error: string) => back(`/konto/termin?${rescheduleId ? `zmiana=${rescheduleId}&` : ""}error=${error}`);

  const booking = rescheduleId ? await getBooking(rescheduleId) : null;
  if (rescheduleId && (!booking || booking.user_id !== userId)) return back("/konto#lekcje");
  // Nowa rezerwacja z puli: podcast z konta, którego dotyczy lekcja (zmiana terminu zostawia podcast).
  const podcastId = String(form.get("podcast") ?? "");
  if (!booking && !(podcastId && (await ownsPodcast(userId, podcastId)))) return retry("account.booking.errPodcast");
  const until = booking ? await rescheduleWindowEnd(userId, booking) : await poolWindowEnd(userId);
  try {
    const free = await freeSlots(until, { excludeIds: rescheduleId ? [rescheduleId] : [] });
    if (!free.some((s) => s.start === start)) return retry("account.booking.errTaken");
  } catch (e) {
    if (e instanceof CalendarUnavailable) return retry("account.booking.errCalendar");
    throw e;
  }

  if (booking) {
    if (!(await requestReschedule(userId, booking.id, start))) return retry("account.booking.errTaken");
    const updated = await getBooking(booking.id);
    if (updated) waitUntil(notifyAdmin("admin.rescheduleRequest", updated).catch((e) => console.error("[bookings]", e)));
    return back("/konto?ok=account.booking.rescheduleSent#lekcje");
  }
  if (!(await bookFromPool(userId, start, podcastId))) return retry("account.booking.errTaken");
  const row = await env.DB.prepare("SELECT * FROM lesson_requests WHERE user_id = ? AND start_ts = ? AND status = 'pending'")
    .bind(userId, start)
    .first<{ user_id: string; meeting1_at: string; podcast_id: string | null }>();
  if (row) waitUntil(notifyAdmin("admin.bookingRequest", row).catch((e) => console.error("[bookings]", e)));
  return back("/konto?ok=account.booking.sent#lekcje");
}
