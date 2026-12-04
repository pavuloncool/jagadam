import Link from "next/link";
import { redirect } from "next/navigation";
import LessonHistory from "@/app/_components/LessonHistory";
import { getBooking, reportBase, reportWindowSec } from "@/lib/bookings";
import { formatDateTime } from "@/lib/format";
import { listLessonHistory } from "@/lib/lessonHistory";
import { formatMeeting } from "@/lib/lessons";
import { getT } from "@/lib/sanity";
import { getSession } from "@/lib/session";

/**
 * Zgłoszenie dotyczące jednej lekcji (link z e-maili `booking.settled`, `booking.forfeited`, `booking.noShow` i z „Moje
 * konto”): rozliczona („lekcja się nie odbyła”) albo przepadła („lekcja się odbyła, zapis jest błędny”).
 * Okno REPORT_WINDOW_HOURS od rozliczenia albo przepadku; po terminie przycisk jest nieaktywny.
 */
export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) redirect(`/logowanie?next=${encodeURIComponent(`/konto/zgloszenie/${id}`)}`);
  const t = await getT();
  const b = await getBooking(Number(id));
  const base = b ? reportBase(b) : null;
  if (!b || b.user_id !== session.user.id || !base) redirect("/konto#lekcje");
  const forfeited = b.status === "forfeited";
  const until = base + reportWindowSec();
  const late = Date.now() / 1000 > until;
  const history = (await listLessonHistory(session.user.id, 200)).filter((r) => r.id === b.id);
  const podcast = history[0]?.podcast ?? "—";
  return (
    <main>
      <p>
        <Link href="/konto#lekcje">{t("refer.back")}</Link>
      </p>
      <h1>{t(forfeited ? "account.report.forfeitedTitle" : "account.report.pageTitle")}</h1>
      <p>
        {t(forfeited ? "account.report.forfeitedLine" : "account.report.line", { date: formatMeeting(b.meeting1_at), podcast })}
      </p>
      <LessonHistory rows={history} t={t} mode="student" />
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
          {t(forfeited ? "account.report.forfeitedSubmit" : "account.report.submit")}
        </button>
      </form>
    </main>
  );
}
