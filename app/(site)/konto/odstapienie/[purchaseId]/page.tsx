import Link from "next/link";
import { redirect } from "next/navigation";
import { formatDate } from "@/lib/format";
import { formatMeeting } from "@/lib/lessons";
import { messageKey } from "@/lib/messages";
import { podcastLabels } from "@/lib/ownedPodcasts";
import { productName } from "@/lib/purchases";
import { listWithdrawable, openBookingsOf, withdrawalAmount } from "@/lib/refunds";
import { getT } from "@/lib/sanity";
import { getSession } from "@/lib/session";
import { formatPLN } from "@/lib/stripe";
import { withdrawAction } from "./actions";

type SP = { podcast?: string; l?: string | string[]; wolne?: string; krok?: string; error?: string };

/**
 * Odstąpienie od umowy przez kursanta, w dwóch krokach (bez JS):
 * 1) wybór nieodbytych lekcji z tego zakupu (zaznaczona lekcja do podcastu, przy którym kliknięto „Odstąp”),
 * 2) podsumowanie: anulowane terminy, co zostaje, kwota z wyliczeniem, potwierdzenie checkboxem.
 */
export default async function WithdrawPage({ params, searchParams }: { params: Promise<{ purchaseId: string }>; searchParams: Promise<SP> }) {
  const { purchaseId: raw } = await params;
  const purchaseId = Number(raw);
  const session = await getSession();
  if (!session) redirect(`/logowanie?next=${encodeURIComponent(`/konto/odstapienie/${raw}`)}`);
  const w = (await listWithdrawable(session.user.id)).find((x) => x.quote.purchaseId === purchaseId);
  if (!w) redirect("/konto?error=account.withdraw.errNone");
  const q = w.quote;
  const sp = await searchParams;
  const error = messageKey(sp.error, ["account.withdraw."]);
  const [t, product, bookings] = await Promise.all([getT(), productName(w.productType), openBookingsOf(purchaseId)]);
  const labels = await podcastLabels([...w.podcastIds, ...bookings.map((b) => b.podcast_id)]);
  const unbooked = Math.max(0, q.undone - bookings.length);
  const perLesson = withdrawalAmount(q, 1);
  const keeps = w.granted;
  const when = (b: (typeof bookings)[number]) => (b.meeting1_at ? formatMeeting(b.meeting1_at) : t("account.withdraw.noDate"));
  const podcastOf = (b: (typeof bookings)[number]) => (b.podcast_id ? (labels.get(b.podcast_id) ?? b.podcast_id) : "");

  // Wybór z adresu (krok 2 albo powrót do kroku 1): tylko rezerwacje tego zakupu, lekcje bez terminu w limicie.
  const asked = new Set([sp.l ?? []].flat().map(Number));
  const picked = bookings.filter((b) => asked.has(b.id));
  const freeRaw = Number(sp.wolne ?? 0);
  const free = Number.isInteger(freeRaw) && freeRaw >= 0 && freeRaw <= unbooked ? freeRaw : 0;
  const n = picked.length + free;
  const confirmStep = sp.krok === "1" && n > 0;

  // Krok 1, pierwsze wejście: zaznaczamy lekcje do klikniętego podcastu; bez takiej rezerwacji jedną lekcję bez terminu.
  const first = sp.krok === undefined && sp.l === undefined;
  const preset = first ? new Set(bookings.filter((b) => b.podcast_id && b.podcast_id === sp.podcast).map((b) => b.id)) : asked;
  const presetFree = first ? (preset.size === 0 && unbooked > 0 ? 1 : 0) : free;

  const header = (
    <>
      <h1>{t("account.withdraw.title")}</h1>
      <p>{t("account.withdraw.purchase", { product, date: formatDate(w.createdAt), paid: formatPLN(q.paid) })}</p>
      <p className="muted">{t("account.withdraw.deadline", { date: formatDate(q.withdrawalUntil) })}</p>
      {error && (
        <p className="error" role="alert">
          {t(error)}
        </p>
      )}
    </>
  );

  if (!confirmStep) {
    return (
      <main>
        {header}
        <h2>{t("account.withdraw.chooseTitle")}</h2>
        <p>{t("account.withdraw.choose", { n: q.undone })}</p>
        {sp.krok === "1" && n === 0 && (
          <p className="error" role="alert">
            {t("account.withdraw.errSelect")}
          </p>
        )}
        <form method="get" className="form">
          <input type="hidden" name="krok" value="1" />
          {bookings.map((b) => (
            <label key={b.id} className="check">
              <input type="checkbox" name="l" value={b.id} defaultChecked={preset.has(b.id)} />
              <span>
                {when(b)}
                {podcastOf(b) && <small className="muted"> · {podcastOf(b)}</small>}
              </span>
            </label>
          ))}
          {unbooked > 0 && (
            <label>
              {t("account.withdraw.free", { n: unbooked })}
              <select name="wolne" defaultValue={String(presetFree)}>
                {Array.from({ length: unbooked + 1 }, (_, i) => (
                  <option key={i} value={i}>
                    {i}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="muted">{t("account.withdraw.perLesson", { amount: formatPLN(perLesson) })}</p>
          <button type="submit">{t("account.withdraw.next")}</button>
        </form>
        <p>
          <Link href="/konto">{t("account.withdraw.back")}</Link>
        </p>
      </main>
    );
  }

  const amount = withdrawalAmount(q, n);
  const changeHref = `/konto/odstapienie/${purchaseId}?${new URLSearchParams([
    ...picked.map((b) => ["l", String(b.id)]),
    ["wolne", String(free)],
    ["krok", "0"],
  ])}`;
  return (
    <main>
      {header}
      <h2>{t("account.withdraw.lessonsTitle")}</h2>
      <p>{t("account.withdraw.lessons", { n, total: q.undone })}</p>
      {picked.length > 0 && (
        <>
          <p>{t("account.withdraw.bookings")}</p>
          <ul>
            {picked.map((b) => (
              <li key={b.id}>
                {when(b)}
                {podcastOf(b) && <small className="muted"> · {podcastOf(b)}</small>}
              </li>
            ))}
          </ul>
        </>
      )}
      {free > 0 && <p>{t("account.withdraw.freePicked", { n: free })}</p>}
      <p>
        <Link href={changeHref}>{t("account.withdraw.change")}</Link>
      </p>

      <h2>{t("account.withdraw.keepsTitle")}</h2>
      {q.undone > n && <p>{t("account.withdraw.rest", { n: q.undone - n })}</p>}
      {keeps.length > 0 && (
        <>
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
        <strong>{formatPLN(amount)}</strong>
      </p>
      {q.catalogValue !== null && (
        <p className="muted">
          {t("account.withdraw.calc", {
            paid: formatPLN(q.paid),
            lessons: n,
            lessonValue: formatPLN(q.lessonValue),
            catalogValue: formatPLN(q.catalogValue),
            amount: formatPLN(amount),
          })}
        </p>
      )}
      <p className="muted">{t("account.withdraw.refundNote")}</p>

      <form action={withdrawAction.bind(null, purchaseId)} className="form">
        {picked.map((b) => (
          <input key={b.id} type="hidden" name="l" value={b.id} />
        ))}
        <input type="hidden" name="wolne" value={free} />
        <label className="check">
          <input type="checkbox" name="confirm" required />
          <span>{t("account.withdraw.confirm", { amount: formatPLN(amount), lessons: n })}</span>
        </label>
        <button type="submit">{t("account.withdraw.submit")}</button>
      </form>
      <p>
        <Link href="/konto">{t("account.withdraw.back")}</Link>
      </p>
    </main>
  );
}
