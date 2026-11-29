import { env } from "cloudflare:workers";
import Link from "next/link";
import { getCatalog } from "@/lib/catalog";
import { getAllPodcasts, getT, pick } from "@/lib/sanity";
import { getSession } from "@/lib/session";

export default async function CatalogPage() {
  const [t, catalog, podcasts, session] = await Promise.all([getT(), getCatalog(), getAllPodcasts(), getSession()]);
  const paid = podcasts.filter((p) => !p.isDemo);
  const owned = new Set<string>();
  if (session) {
    const { results } = await env.DB.prepare("SELECT podcast_id FROM entitlements WHERE user_id = ?")
      .bind(session.user.id)
      .all<{ podcast_id: string }>();
    results.forEach((r) => owned.add(r.podcast_id));
  }
  const pkg = catalog.lesson_package;

  return (
    <main>
      <h1>{t("catalog.title")}</h1>
      <p>{t("catalog.intro")}</p>

      <article className="card">
        <h2>{pkg.name}</h2>
        <p>{pkg.description}</p>
        <Link className="button" href="/zakup/lesson_package">
          {t("catalog.packageCta", { price: pkg.price })}
        </Link>
      </article>

      {paid.length === 0 && <p className="muted">{t("catalog.empty")}</p>}
      {paid.map((p) => (
        <article key={p._id} className="card">
          <h3>
            {pick(p.title)} {p.level && <small className="muted">· {p.level}</small>}
          </h3>
          {p.topic && <p className="muted">{pick(p.topic)}</p>}
          {p.description && <p>{pick(p.description)}</p>}
          <div className="row">
            {owned.has(p._id) ? (
              <Link href="/konto">{t("catalog.owned")}</Link>
            ) : (
              <Link className="button" href={`/zakup/podcast?podcast=${encodeURIComponent(p._id)}`}>
                {t("catalog.buy", { price: catalog.podcast.price })}
              </Link>
            )}
            <Link className="button" href={`/zakup/podcast_lesson?podcast=${encodeURIComponent(p._id)}`}>
              {t("catalog.buyWithLesson", { price: catalog.podcast_lesson.price })}
            </Link>
          </div>
        </article>
      ))}
    </main>
  );
}
