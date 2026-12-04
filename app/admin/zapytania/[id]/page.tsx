import { env } from "cloudflare:workers";
import { VALIDITY_MONTHS } from "@/lib/validity";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { formatDate } from "@/lib/format";
import { CUSTOM_ENT_WHERE, DELIVERED_COUNT_SQL, offerItems, offerPodcastIds, offerUrl, suggestedMinimum, type Lead, type Offer } from "@/lib/offers";
import { getOnSaleIds, isOfferable } from "@/lib/sale";
import { getAllPodcasts, getT, pick } from "@/lib/sanity";
import { formatPLN } from "@/lib/stripe";
import { assignOfferPodcast, cancelOffer, createOffer, resendOffer, setLeadClosed } from "./actions";

type OfferRow = Offer & { p_status: string | null; u_name: string | null; delivered: number; ready_json: string | null };

function assignedIds(o: { ready_json: string | null }): string[] {
  try {
    const v = JSON.parse(o.ready_json ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export default async function AdminLead({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string; offer?: string }>;
}) {
  const id = Number((await params).id);
  const { error, ok, offer: offerParam } = await searchParams;
  const offerFocus = Number(offerParam) || null;
  if (!Number.isInteger(id)) notFound();
  const lead = await env.DB.prepare("SELECT * FROM leads WHERE id = ?").bind(id).first<Lead>();
  if (!lead) notFound();
  // Zgłoszenie „ustalmy mój poziom” obsługuje się w karcie kursanta (sekcja „Poziom”).
  if (lead.kind === "level" && lead.user_id) redirect(`/admin/uzytkownicy/${lead.user_id}#poziom`);

  const [t, podcasts, onSale, offers, account] = await Promise.all([
    getT(),
    getAllPodcasts(),
    getOnSaleIds(),
    env.DB.prepare(
      `SELECT o.*, p.status AS p_status, u.name AS u_name,
              ${DELIVERED_COUNT_SQL} AS delivered,
              (SELECT json_group_array(e.podcast_id) FROM entitlements e WHERE ${CUSTOM_ENT_WHERE}) AS ready_json
       FROM offers o LEFT JOIN purchases p ON p.id = o.purchase_id LEFT JOIN users u ON u.id = o.user_id
       WHERE o.lead_id = ? ORDER BY o.created_at DESC, o.id DESC`,
    )
      .bind(id)
      .all<OfferRow>(),
    env.DB.prepare("SELECT id, name FROM users WHERE id = ? OR email = ? LIMIT 1")
      .bind(lead.user_id, lead.email)
      .first<{ id: string; name: string }>(),
  ]);
  // Komunikat o przypisaniu podcastu pokazujemy w ramce oferty; na górze tylko, gdy takiej ramki nie ma.
  const focusShown = offers.results.some((o) => o.id === offerFocus && o.status === "paid" && o.custom_podcasts > 0);
  const paid = podcasts.filter((p) => !p.isDemo);
  // Do nowej oferty tylko gotowe podcasty (wystawione albo na zamówienie z nagraniem).
  const offerable = podcasts.filter((p) => isOfferable(p, onSale));
  const titles = new Map(podcasts.map((p) => [p._id, pick(p.title) ?? p._id]));
  const hint = suggestedMinimum(lead.podcasts_count ?? 0, lead.lessons_count ?? 0);

  return (
    <>
      <p>
        <Link href="/admin/zapytania">{t("admin.leads.back")}</Link>
      </p>
      <h1>{lead.name ?? lead.email}</h1>
      {!focusShown && ok && <p className="notice">{t(ok)}</p>}
      {!focusShown && error && (
        <p className="error" role="alert">
          {t(error)}
        </p>
      )}

      <table>
        <tbody>
          <tr>
            <th>{t("lead.email")}</th>
            <td>
              <a href={`mailto:${lead.email}`}>{lead.email}</a>
              {account && (
                <>
                  {" · "}
                  <Link href={`/admin/uzytkownicy/${account.id}`}>{t("admin.leads.account", { name: account.name })}</Link>
                </>
              )}
            </td>
          </tr>
          <tr>
            <th>{t("lead.goal")}</th>
            <td style={{ whiteSpace: "pre-line" }}>{lead.goal}</td>
          </tr>
          <tr>
            <th>{t("lead.industry")}</th>
            <td>{lead.industry ?? "—"}</td>
          </tr>
          <tr>
            <th>{t("lead.level")}</th>
            <td>{lead.level ? t(`lead.level.${lead.level}`) : "—"}</td>
          </tr>
          <tr>
            <th>{t("admin.leads.colWhat")}</th>
            <td>{t("admin.leads.counts", { podcasts: lead.podcasts_count ?? 0, lessons: lead.lessons_count ?? 0 })}</td>
          </tr>
          <tr>
            <th>{t("lead.message")}</th>
            <td style={{ whiteSpace: "pre-line" }}>{lead.message ?? "—"}</td>
          </tr>
          <tr>
            <th>{t("admin.leads.colDate")}</th>
            <td>
              {formatDate(lead.created_at)} · {t("admin.leads.privacy", { version: lead.privacy_version ?? "—" })}
            </td>
          </tr>
          <tr>
            <th>{t("admin.leads.colStatus")}</th>
            <td className="row">
              {t(`admin.leads.status.${lead.status}`)}
              {(lead.status === "new" || lead.status === "offer_sent" || lead.status === "closed") && (
                <form action={setLeadClosed.bind(null, id, lead.status !== "closed")}>
                  <button type="submit" className="link">
                    {t(lead.status === "closed" ? "admin.leads.reopen" : "admin.leads.close")}
                  </button>
                </form>
              )}
            </td>
          </tr>
        </tbody>
      </table>

      <h2>{t("admin.offer.listTitle")}</h2>
      {offers.results.length === 0 && <p className="muted">{t("admin.offer.none")}</p>}
      {offers.results.map((o) => (
        <article key={o.id} className="card">
          <p>
            <strong>{formatPLN(o.amount_pln)}</strong> · {t(`admin.offer.status.${o.status}`)} · {formatDate(o.created_at)}
            {o.paid_at && ` · ${t("admin.offer.paidAt", { date: formatDate(o.paid_at) })}`}
          </p>
          <ul>
            {offerItems(t, o, titles).map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
          {o.note && <p style={{ whiteSpace: "pre-line" }}>{o.note}</p>}
          <p className="muted">
            {t("admin.offer.sentTo", { email: o.email })}
            {o.user_id && (
              <>
                {" · "}
                <Link href={`/admin/uzytkownicy/${o.user_id}`}>{t("admin.leads.account", { name: o.u_name ?? o.user_id })}</Link>
              </>
            )}
          </p>
          {o.status === "sent" && (
            <div className="row">
              <input readOnly value={offerUrl(o.token)} size={60} aria-label={t("admin.offer.link")} />
              <form action={resendOffer.bind(null, id, o.id)}>
                <button type="submit">{t("admin.offer.resend")}</button>
              </form>
              <form action={cancelOffer.bind(null, id, o.id)}>
                <button type="submit">{t("admin.offer.cancel")}</button>
              </form>
            </div>
          )}
          {o.status === "paid" && o.custom_podcasts > 0 && (
            <>
              <p>{t("admin.offer.delivered", { n: o.delivered, total: o.custom_podcasts })}</p>
              {assignedIds(o).length > 0 && (
                <ul>
                  {assignedIds(o).map((pid) => (
                    <li key={pid}>
                      <Link href={`/admin/podcasty/${encodeURIComponent(pid)}`}>{titles.get(pid) ?? pid}</Link>
                    </li>
                  ))}
                </ul>
              )}
              {offerFocus === o.id && ok && <p className="notice">{t(ok)}</p>}
              {offerFocus === o.id && error && (
                <p className="error" role="alert">
                  {t(error)}
                </p>
              )}
              {o.delivered < o.custom_podcasts && (
                <form action={assignOfferPodcast.bind(null, id, o.id)} className="row">
                  <select name="podcastId" required defaultValue="">
                    <option value="" disabled>
                      {t("admin.offer.choosePodcast")}
                    </option>
                    {paid
                      .filter((p) => !offerPodcastIds(o).includes(p._id))
                      .map((p) => (
                        <option key={p._id} value={p._id}>
                          {pick(p.title)}
                          {p.isPrivate ? ` (${t("admin.offer.private")})` : ""}
                        </option>
                      ))}
                  </select>
                  <button type="submit">{t("admin.offer.assign")}</button>
                </form>
              )}
              <p className="muted">{t("admin.offer.assignHint")}</p>
            </>
          )}
        </article>
      ))}

      {lead.status !== "paid" && (
        <>
          <h2>{t("admin.offer.createTitle")}</h2>
          <p className="muted">{t("admin.offer.hint", { min: formatPLN(hint) })}</p>
          <form action={createOffer.bind(null, id)} className="form">
            <label>
              {t("admin.offer.amount")}
              <input name="amount" required inputMode="decimal" placeholder="0" defaultValue={hint ? String(hint / 100) : ""} />
            </label>
            <div className="row">
              <label>
                {t("admin.offer.lessons")}
                <input name="lessons" type="number" min={0} max={50} defaultValue={lead.lessons_count ?? 0} />
              </label>
              <label>
                {t("admin.offer.custom")}
                <input name="custom" type="number" min={0} max={50} defaultValue={lead.podcasts_count ?? 0} />
              </label>
              <label>
                {t("admin.offer.validity")}
                <input name="validity" type="number" min={1} max={24} defaultValue={VALIDITY_MONTHS} />
              </label>
            </div>
            {offerable.length > 0 && (
              <details>
                <summary>{t("admin.offer.existing")}</summary>
                {offerable.map((p) => (
                  <label key={p._id} className="check">
                    <input type="checkbox" name="podcastId" value={p._id} />
                    <span>
                      {pick(p.title)}
                      {p.isPrivate ? ` (${t("admin.offer.private")})` : ""}
                    </span>
                  </label>
                ))}
              </details>
            )}
            <label>
              {t("admin.offer.note")}
              <textarea name="note" rows={4} maxLength={2000} />
            </label>
            <label>
              {t("admin.offer.email")}
              <input name="email" type="email" required defaultValue={lead.email} />
            </label>
            {offers.results.some((o) => o.status === "sent") && <p className="muted">{t("admin.offer.replaces")}</p>}
            <button type="submit">{t("admin.offer.submit")}</button>
          </form>
        </>
      )}
    </>
  );
}
