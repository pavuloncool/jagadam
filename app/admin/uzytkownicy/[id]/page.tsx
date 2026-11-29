import { env } from "cloudflare:workers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAllPodcasts, getT, pick } from "@/lib/sanity";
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

  const [t, podcasts, ents, balance] = await Promise.all([
    getT(),
    getAllPodcasts(),
    env.DB.prepare("SELECT podcast_id, source, created_at FROM entitlements WHERE user_id = ? ORDER BY created_at")
      .bind(id)
      .all<{ podcast_id: string; source: string; created_at: number }>(),
    env.DB.prepare("SELECT lessons_total, lessons_used FROM lesson_balance WHERE user_id = ?")
      .bind(id)
      .first<{ lessons_total: number; lessons_used: number }>(),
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
