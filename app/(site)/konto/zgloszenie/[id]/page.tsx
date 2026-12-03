import Link from "next/link";
import { redirect } from "next/navigation";
import { getBooking, reportWindowSec } from "@/lib/bookings";
import { formatDateTime } from "@/lib/format";
import { formatMeeting } from "@/lib/lessons";
import { getT } from "@/lib/sanity";
import { getSession } from "@/lib/session";

/**
 * „Lekcja się nie odbyła”: formularz zgłoszenia w REPORT_WINDOW_HOURS od rozliczenia (link z e-maila
 * `booking.settled` i z „Moje konto”). Po terminie przycisk jest nieaktywny.
 */
export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) redirect(`/logowanie?next=${encodeURIComponent(`/konto/zgloszenie/${id}`)}`);
  const t = await getT();
  const b = await getBooking(Number(id));
  if (!b || b.user_id !== session.user.id || b.status !== "done" || !b.settled_at) redirect("/konto#lekcje");
  const until = b.settled_at + reportWindowSec();
  const late = Date.now() / 1000 > until;
  return (
    <main>
      <p>
        <Link href="/konto#lekcje">{t("refer.back")}</Link>
      </p>
      <h1>{t("account.report.pageTitle")}</h1>
      <p>{t("account.report.line", { date: formatMeeting(b.meeting1_at) })}</p>
      {late ? (
        <p className="notice">{t("account.report.closed", { until: formatDateTime(until) })}</p>
      ) : (
        <p className="muted">{t("account.report.hint", { until: formatDateTime(until) })}</p>
      )}
      <form method="post" action="/api/lessons/report" className="form">
        <input type="hidden" name="id" value={b.id} />
        <label>
          {t("account.report.message")}
          <textarea name="message" rows={4} maxLength={2000} disabled={late} />
        </label>
        <button type="submit" disabled={late}>
          {t("account.report.submit")}
        </button>
      </form>
    </main>
  );
}
