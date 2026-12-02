import Link from "next/link";
import { redirect } from "next/navigation";
import { formatDate } from "@/lib/format";
import { formatMeeting } from "@/lib/lessons";
import { messageKey } from "@/lib/messages";
import { podcastLabels } from "@/lib/ownedPodcasts";
import { productName } from "@/lib/purchases";
import { listWithdrawable, openBookingsOf } from "@/lib/refunds";
import { getT } from "@/lib/sanity";
import { getSession } from "@/lib/session";
import { formatPLN } from "@/lib/stripe";
import { withdrawAction } from "./actions";

/**
 * Odstąpienie od umowy przez kursanta: co odchodzi (nieodbyte lekcje i ich terminy), co zostaje (podcasty),
 * kwota zwrotu z wyliczeniem; potwierdzenie checkboxem. Bez admina.
 */
export default async function WithdrawPage({
  params,
  searchParams,
}: {
  params: Promise<{ purchaseId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { purchaseId: raw } = await params;
  const purchaseId = Number(raw);
  const session = await getSession();
  if (!session) redirect(`/logowanie?next=${encodeURIComponent(`/konto/odstapienie/${raw}`)}`);
  const w = (await listWithdrawable(session.user.id)).find((x) => x.quote.purchaseId === purchaseId);
  if (!w) redirect("/konto?error=account.withdraw.errNone");
  const q = w.quote;
  const error = messageKey((await searchParams).error, ["account.withdraw."]);
  const [t, product, bookings] = await Promise.all([getT(), productName(w.productType), openBookingsOf(purchaseId)]);
  const labels = await podcastLabels([...new Set([...w.podcastIds, ...bookings.flatMap((b) => (b.podcast_id ? [b.podcast_id] : []))])]);
  const keeps = w.productType === "lesson_addon" ? [] : w.podcastIds;

  return (
    <main>
      <h1>{t("account.withdraw.title")}</h1>
      <p>{t("account.withdraw.purchase", { product, date: formatDate(w.createdAt), paid: formatPLN(q.paid) })}</p>
      <p className="muted">{t("account.withdraw.deadline", { date: formatDate(q.withdrawalUntil) })}</p>

      <h2>{t("account.withdraw.lessonsTitle")}</h2>
      <p>{t("account.withdraw.lessons", { n: q.undone })}</p>
      {bookings.length > 0 && (
        <>
          <p>{t("account.withdraw.bookings")}</p>
          <ul>
            {bookings.map((b) => (
              <li key={b.meeting1_at}>
                {formatMeeting(b.meeting1_at)}
                {b.podcast_id && <small className="muted"> · {labels.get(b.podcast_id) ?? b.podcast_id}</small>}
              </li>
            ))}
          </ul>
        </>
      )}

      {keeps.length > 0 && (
        <>
          <h2>{t("account.withdraw.keepsTitle")}</h2>
          <p>{t("account.withdraw.keeps")}</p>
          <ul>
            {keeps.map((id) => (
              <li key={id}>{labels.get(id) ?? id}</li>
            ))}
          </ul>
        </>
      )}

      <h2>{t("account.withdraw.amountTitle")}</h2>
      <p>
        <strong>{formatPLN(q.proportional ?? 0)}</strong>
      </p>
      {q.catalogValue !== null && (
        <p className="muted">
          {t("account.withdraw.calc", {
            paid: formatPLN(q.paid),
            lessons: q.undone,
            lessonValue: formatPLN(q.lessonValue),
            catalogValue: formatPLN(q.catalogValue),
            amount: formatPLN(q.proportional ?? 0),
          })}
        </p>
      )}
      <p className="muted">{t("account.withdraw.refundNote")}</p>

      {error && (
        <p className="error" role="alert">
          {t(error)}
        </p>
      )}
      <form action={withdrawAction.bind(null, purchaseId)} className="form">
        <label className="check">
          <input type="checkbox" name="confirm" required />
          <span>{t("account.withdraw.confirm", { amount: formatPLN(q.proportional ?? 0), lessons: q.undone })}</span>
        </label>
        <button type="submit">{t("account.withdraw.submit")}</button>
      </form>
      <p>
        <Link href="/konto">{t("account.withdraw.back")}</Link>
      </p>
    </main>
  );
}
