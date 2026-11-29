import { env } from "cloudflare:workers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatDate } from "@/lib/format";
import { getAllPodcasts, getT, pick } from "@/lib/sanity";
import { formatPLN } from "@/lib/stripe";
import { giftLessons, giftPodcast, revokeGift, useLesson } from "./actions";

type User = {
  id: string;
  name: string;
  email: string;
  emailVerified: number;
  role: string;
  marketingConsent: number;
  termsVersionAccepted: string | null;
  privacyVersionAccepted: string | null;
  createdAt: string;
  lastLoginAt: string | null;
};

export default async function AdminUser({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { id } = await params;
  const { error, ok } = await searchParams;
  const user = await env.DB.prepare(
    `SELECT id, name, email, emailVerified, role, marketingConsent, termsVersionAccepted, privacyVersionAccepted,
            createdAt, lastLoginAt FROM users WHERE id = ?`,
  )
    .bind(id)
    .first<User>();
  if (!user) notFound();

  const [t, podcasts, ents, balance, purchases, ledger, requests] = await Promise.all([
    getT(),
    getAllPodcasts(),
    env.DB.prepare("SELECT podcast_id, source, created_at FROM entitlements WHERE user_id = ? ORDER BY created_at")
      .bind(id)
      .all<{ podcast_id: string; source: string; created_at: number }>(),
    env.DB.prepare("SELECT lessons_total, lessons_used FROM lesson_balance WHERE user_id = ?")
      .bind(id)
      .first<{ lessons_total: number; lessons_used: number }>(),
    env.DB.prepare(
      `SELECT p.id, p.product_type, p.amount_pln, p.status, p.created_at, p.base_purchase_id, p.lessons_granted,
              k.picks_total, k.picks_used
       FROM purchases p LEFT JOIN podcast_picks k ON k.purchase_id = p.id
       WHERE p.user_id = ? ORDER BY p.created_at DESC`,
    )
      .bind(id)
      .all<{
        id: number;
        product_type: string;
        amount_pln: number;
        status: string;
        created_at: number;
        base_purchase_id: number | null;
        lessons_granted: number;
        picks_total: number | null;
        picks_used: number | null;
      }>(),
    env.DB.prepare(
      `SELECT l.id, l.kind, l.delta_total, l.delta_used, l.created_at, l.purchase_id,
              p.product_type, r.code, u.name AS referee
       FROM lesson_ledger l
       LEFT JOIN purchases p ON p.id = l.purchase_id
       LEFT JOIN referral_rewards r ON r.id = l.reward_id
       LEFT JOIN users u ON u.id = r.referee_id
       WHERE l.user_id = ? ORDER BY l.created_at DESC, l.id DESC`,
    )
      .bind(id)
      .all<{
        id: number;
        kind: string;
        delta_total: number;
        delta_used: number;
        created_at: number;
        purchase_id: number | null;
        product_type: string | null;
        code: string | null;
        referee: string | null;
      }>(),
    env.DB.prepare("SELECT id, message, created_at FROM lesson_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT 10")
      .bind(id)
      .all<{ id: number; message: string | null; created_at: number }>(),
  ]);
  const title = new Map(podcasts.map((p) => [p._id, pick(p.title) ?? p._id]));
  const owned = new Set(ents.results.map((e) => e.podcast_id));
  const total = balance?.lessons_total ?? 0;
  const used = balance?.lessons_used ?? 0;

  return (
    <>
      <p>
        <Link href="/admin/uzytkownicy">← {t("admin.nav.users")}</Link>
      </p>
      <h1>{user.name}</h1>
      <p className="muted">
        {user.email} · {user.emailVerified ? t("admin.users.verified") : t("admin.users.unverified")}
        {user.role === "admin" && ` · ${t("admin.users.admin")}`}
        <br />
        {t("admin.users.legal", {
          terms: user.termsVersionAccepted ?? "—",
          privacy: user.privacyVersionAccepted ?? "—",
        })}{" "}
        · {user.marketingConsent ? t("admin.users.marketingYes") : t("admin.users.marketingNo")}
      </p>

      {error && <p className="error" role="alert">{t(error)}</p>}
      {ok && <p className="notice">{t(ok)}</p>}

      {requests.results.length > 0 && (
        <section className="notice">
          <h2>{t("admin.requests.title")}</h2>
          <ul>
            {requests.results.map((r) => (
              <li key={r.id}>
                {formatDate(r.created_at)}: {r.message ?? "—"}
              </li>
            ))}
          </ul>
          <p>{t("admin.lessons.balance", { left: total - used, total, used })}</p>
        </section>
      )}

      <section>
        <h2>{t("admin.purchases.title")}</h2>
        {purchases.results.length === 0 && <p className="muted">{t("admin.purchases.empty")}</p>}
        {purchases.results.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>{t("admin.purchases.colProduct")}</th>
                <th>{t("admin.purchases.colAmount")}</th>
                <th>{t("admin.purchases.colStatus")}</th>
                <th>{t("admin.purchases.colDetails")}</th>
                <th>{t("admin.purchases.colDate")}</th>
              </tr>
            </thead>
            <tbody>
              {purchases.results.map((p) => (
                <tr key={p.id}>
                  <td>{p.id}</td>
                  <td>{t(`admin.product.${p.product_type}`)}</td>
                  <td>{formatPLN(p.amount_pln)}</td>
                  <td className={p.status === "needs_review" ? "error" : undefined}>{t(`admin.status.${p.status}`)}</td>
                  <td>
                    {p.lessons_granted > 0 && t("admin.purchases.lessons", { n: p.lessons_granted })}
                    {p.picks_total !== null &&
                      ` · ${t("admin.purchases.picks", { used: p.picks_used ?? 0, total: p.picks_total })}`}
                    {p.base_purchase_id !== null && ` · ${t("admin.purchases.base", { id: p.base_purchase_id })}`}
                  </td>
                  <td>{formatDate(p.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <h2>{t("admin.lessons.title")}</h2>
        <p>{t("admin.lessons.balance", { left: total - used, total, used })}</p>
        <div className="row">
          <form action={giftLessons.bind(null, id)} className="row">
            <input name="lessons" type="number" defaultValue={1} min={-50} max={50} step={1} required />
            <button type="submit">{t("admin.gift.lessonsSubmit")}</button>
          </form>
          <form action={useLesson.bind(null, id)}>
            <button type="submit" disabled={total - used <= 0}>
              {t("admin.lessons.useSubmit")}
            </button>
          </form>
        </div>
        <small className="muted">{t("admin.gift.lessonsHint")}</small>

        <h3>{t("admin.ledger.title")}</h3>
        {ledger.results.length === 0 && <p className="muted">{t("admin.ledger.empty")}</p>}
        {ledger.results.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>{t("admin.ledger.colDate")}</th>
                <th>{t("admin.ledger.colEvent")}</th>
                <th>{t("admin.ledger.colChange")}</th>
              </tr>
            </thead>
            <tbody>
              {ledger.results.map((l) => (
                <tr key={l.id}>
                  <td>{formatDate(l.created_at)}</td>
                  <td>
                    {t(`admin.ledger.kind.${l.kind}`)}
                    {l.product_type && ` · ${t(`admin.product.${l.product_type}`)} (#${l.purchase_id})`}
                    {l.code && ` · ${l.code}${l.referee ? ` (${t("admin.ledger.referee", { name: l.referee })})` : ""}`}
                  </td>
                  <td>
                    {l.delta_total !== 0 && t("admin.ledger.deltaTotal", { n: l.delta_total > 0 ? `+${l.delta_total}` : l.delta_total })}
                    {l.delta_total !== 0 && l.delta_used !== 0 && " · "}
                    {l.delta_used !== 0 && t("admin.ledger.deltaUsed", { n: l.delta_used })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

      </section>

      <section>
        <h2>{t("admin.access.title")}</h2>
        {ents.results.length === 0 && <p className="muted">{t("admin.access.empty")}</p>}
        <ul>
          {ents.results.map((e) => (
            <li key={e.podcast_id} className="row">
              <span>
                {title.get(e.podcast_id) ?? e.podcast_id} <small className="badge">{t(`admin.source.${e.source}`)}</small>
              </span>
              {e.source === "gift" && (
                <form action={revokeGift.bind(null, id, e.podcast_id)}>
                  <button type="submit" className="link">
                    {t("admin.gift.revoke")}
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>

        <form action={giftPodcast.bind(null, id)} className="row">
          <select name="podcastId" required defaultValue="">
            <option value="" disabled>
              {t("admin.gift.choosePodcast")}
            </option>
            {podcasts
              .filter((p) => !owned.has(p._id))
              .map((p) => (
                <option key={p._id} value={p._id}>
                  {pick(p.title) ?? p._id}
                </option>
              ))}
          </select>
          <button type="submit">{t("admin.gift.podcastSubmit")}</button>
        </form>
      </section>
    </>
  );
}
