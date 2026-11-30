import { env } from "cloudflare:workers";
import Link from "next/link";
import { getCatalog } from "@/lib/catalog";
import { formatDate } from "@/lib/format";
import { messageKey, VERIFY_LINK_ERROR } from "@/lib/messages";
import { getContinuationBase, picksLeft } from "@/lib/purchases";
import { PRODUCTS } from "@/lib/products";
import { getOnSaleIds, isSellable, packageAvailability, type PackageAvailability } from "@/lib/sale";
import PackageUnavailable from "../_components/PackageUnavailable";
import { getAllPodcasts, getT, pick } from "@/lib/sanity";
import { getSession } from "@/lib/session";

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const params = await searchParams;
  const ok = messageKey(params.ok, ["pick."]);
  const error = messageKey(params.error, ["purchase.", "pick."], VERIFY_LINK_ERROR);
  const [t, catalog, podcasts, session, onSale] = await Promise.all([
    getT(),
    getCatalog(),
    getAllPodcasts(),
    getSession(),
    getOnSaleIds(),
  ]);

  const owned = new Set<string>();
  let picks = 0;
  let base: Awaited<ReturnType<typeof getContinuationBase>> = null;
  let avail: PackageAvailability = { ok: true };
  if (session) {
    const [ents, p, b] = await Promise.all([
      env.DB.prepare("SELECT podcast_id FROM entitlements WHERE user_id = ?")
        .bind(session.user.id)
        .all<{ podcast_id: string }>(),
      picksLeft(session.user.id),
      getContinuationBase(session.user.id),
    ]);
    ents.results.forEach((r) => owned.add(r.podcast_id));
    picks = p;
    base = b;
    avail = await packageAvailability(session.user.id, (b ? PRODUCTS.package_continuation : PRODUCTS.lesson_package).picks);
  }
  // Posiadane podcasty (bez demo, także na zamówienie) tylko do słuchania; sprzedaż osobno w „Dokup”.
  const yours = podcasts.filter((p) => owned.has(p._id) && !p.isDemo);
  // W sprzedaży tylko podcasty wystawione przez admina (lib/sale.ts).
  const forSale = podcasts.filter((p) => isSellable(p, onSale) && !owned.has(p._id));
  const hasStuff = yours.length > 0 || picks > 0 || !!base;
  const pkg = catalog.lesson_package;
  const cont = catalog.package_continuation;

  return (
    <main>
      <h1>{t("catalog.title")}</h1>
      <p>{t("catalog.intro")}</p>

      {ok && <p className="notice">{t(ok)}</p>}
      {error && (
        <p className="error" role="alert">
          {t(error)}
        </p>
      )}

      {yours.length > 0 && (
        <section id="twoje">
          <h2>{t("catalog.yours")}</h2>
          {yours.map((p) => (
            <article key={p._id} className="card">
              <h3>
                {pick(p.title)} {p.level && <small className="muted">· {p.level}</small>}
              </h3>
              {p.topic && <p className="muted">{pick(p.topic)}</p>}
              <p>
                <Link className="button" href={`/podcast/${encodeURIComponent(p._id)}`}>
                  {t("catalog.listen")}
                </Link>
              </p>
            </article>
          ))}
        </section>
      )}

      <section id="dokup">
        {hasStuff && (
          <>
            <h2>{t("catalog.buyMore")}</h2>
            <p className="muted">{t("catalog.buyMoreIntro")}</p>
          </>
        )}

        {base ? (
          <article className="card">
            <h2>{cont.name}</h2>
            <p>{cont.description}</p>
            <p className="muted">{t("catalog.continuationUntil", { date: formatDate(base.expiresAt) })}</p>
            {avail.ok ? (
              <Link className="button" href="/zakup/package_continuation">
                {t("catalog.continuationCta", { price: cont.price })}
              </Link>
            ) : (
              <PackageUnavailable avail={avail} t={t} />
            )}
          </article>
        ) : (
          <article className="card">
            <h2>{pkg.name}</h2>
            <p>{pkg.description}</p>
            {avail.ok ? (
              <Link className="button" href="/zakup/lesson_package">
                {t("catalog.packageCta", { price: pkg.price })}
              </Link>
            ) : (
              <PackageUnavailable avail={avail} t={t} />
            )}
          </article>
        )}

        {picks > 0 && <p className="notice">{t("catalog.picksLeft", { n: picks })}</p>}

        {forSale.length === 0 && <p className="muted">{t(yours.length > 0 ? "catalog.allOwned" : "catalog.empty")}</p>}
        {forSale.map((p) => {
          const q = `?podcast=${encodeURIComponent(p._id)}`;
          return (
            <article key={p._id} className="card">
              <h3>
                {pick(p.title)} {p.level && <small className="muted">· {p.level}</small>}
              </h3>
              {p.topic && <p className="muted">{pick(p.topic)}</p>}
              {p.description && <p>{pick(p.description)}</p>}
              <div className="row">
                {picks > 0 && (
                  <form method="post" action="/api/package/pick">
                    <input type="hidden" name="podcastId" value={p._id} />
                    <button type="submit">{t("catalog.pick", { n: picks })}</button>
                  </form>
                )}
                <Link className="button" href={`/zakup/podcast${q}`}>
                  {t("catalog.buy", { price: catalog.podcast.price })}
                </Link>
                <Link className="button" href={`/zakup/podcast_lesson${q}`}>
                  {t("catalog.buyWithLesson", { price: catalog.podcast_lesson.price })}
                </Link>
              </div>
            </article>
          );
        })}
      </section>
    </main>
  );
}
