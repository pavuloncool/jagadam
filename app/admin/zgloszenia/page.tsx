import Link from "next/link";
import { listClaims } from "@/lib/claims";
import { formatDateTime } from "@/lib/format";
import { formatMeeting } from "@/lib/lessons";
import { messageKey } from "@/lib/messages";
import { podcastLabels } from "@/lib/ownedPodcasts";
import { getT } from "@/lib/sanity";
import { formatPLN } from "@/lib/stripe";
import { decide } from "./actions";

/**
 * Zgłoszenia kursantów z terminem odpowiedzi (14 dni): „lekcja się nie odbyła”, reklamacje, wnioski o zwrot
 * z dobrej woli, zwroty po odwołaniu, których system nie wykonał sam. Zwrot pieniędzy: „Zwrot z mojej winy”
 * w karcie kursanta, potem tutaj „Uznaj”.
 */
export default async function AdminClaims({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; zamkniete?: string }> }) {
  const sp = await searchParams;
  const ok = messageKey(sp.ok, ["admin.claims."]);
  const error = messageKey(sp.error, ["admin.claims."]);
  const closed = sp.zamkniete === "1";
  const [t, claims] = await Promise.all([getT(), listClaims({ status: closed ? "closed" : "open" })]);
  const labels = await podcastLabels(claims.map((c) => c.podcast_id));
  const now = Math.floor(Date.now() / 1000);

  return (
    <>
      <h1>{t("admin.claims.title")}</h1>
      <p className="muted">{t("admin.claims.hint")}</p>
      <p>
        <Link href={closed ? "/admin/zgloszenia" : "/admin/zgloszenia?zamkniete=1"}>
          {t(closed ? "admin.claims.showOpen" : "admin.claims.showClosed")}
        </Link>
      </p>
      {ok && <p className="notice">{t(ok)}</p>}
      {error && (
        <p className="error" role="alert">
          {t(error)}
        </p>
      )}
      {claims.length === 0 && <p className="muted">{t("admin.claims.empty")}</p>}
      {claims.map((c) => (
        <article key={c.id} id={`zgloszenie-${c.id}`} className={c.status === "open" && c.due_at - now < 3 * 86400 ? "card notice" : "card"}>
          <p>
            <strong>{t(`admin.claims.kind.${c.kind}`)}</strong> #{c.id} ·{" "}
            <Link href={`/admin/uzytkownicy/${c.user_id}#zgloszenia`}>{c.name}</Link> ({c.email}) · {formatDateTime(c.created_at)}
          </p>
          {c.meeting1_at && (
            <p>
              {t("admin.claims.lesson", { date: formatMeeting(c.meeting1_at) })}
              {c.podcast_id && <> · {labels.get(c.podcast_id) ?? c.podcast_id}</>}
              {c.booking_status && ["done", "forfeited"].includes(c.booking_status) && <> · {t(`history.status.${c.booking_status}`)}</>}
            </p>
          )}
          {c.product_type && (
            <p>
              {t("admin.claims.purchaseLine", {
                product: t(`admin.product.${c.product_type}`),
                date: formatDateTime(c.purchase_at ?? 0),
                amount: formatPLN(c.amount_pln ?? 0),
              })}{" "}
              <Link href={`/admin/uzytkownicy/${c.user_id}`}>{t("admin.claims.refundLink")}</Link>
            </p>
          )}
          <p>{c.message ?? "—"}</p>
          {c.status === "open" ? (
            <>
              <p className={c.due_at < now ? "error" : "muted"}>{t("admin.claims.due", { date: formatDateTime(c.due_at) })}</p>
              <p className="muted">{t(`admin.claims.acceptHint.${c.kind}`)}</p>
              <form action={decide.bind(null, c.id, true)} className="form">
                <label>
                  {t("admin.claims.note")}
                  <textarea name="note" rows={2} maxLength={2000} />
                </label>
                <div className="row">
                  <button type="submit">{t("admin.claims.accept")}</button>
                  <button type="submit" formAction={decide.bind(null, c.id, false)}>
                    {t("admin.claims.reject")}
                  </button>
                </div>
              </form>
            </>
          ) : (
            <p className="muted">
              {t(`admin.claims.status.${c.status}`)} · {formatDateTime(c.decided_at ?? 0)}
              {c.decision_note && ` · ${c.decision_note}`}
            </p>
          )}
        </article>
      ))}
    </>
  );
}
