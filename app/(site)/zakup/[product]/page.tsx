import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getCatalog } from "@/lib/catalog";
import { formatDate } from "@/lib/format";
import { getContinuationBase } from "@/lib/purchases";
import { PRODUCTS, isProductKey } from "@/lib/products";
import { getPodcast, getT, pick } from "@/lib/sanity";
import { getSession } from "@/lib/session";

/** Podsumowanie przed płatnością: produkt, cena i obowiązkowa zgoda na natychmiastowy dostęp. */
export default async function PurchasePage({
  params,
  searchParams,
}: {
  params: Promise<{ product: string }>;
  searchParams: Promise<{ podcast?: string; error?: string }>;
}) {
  const { product } = await params;
  const { podcast: podcastId, error } = await searchParams;
  if (!isProductKey(product)) notFound();
  const cfg = PRODUCTS[product];

  const [t, catalog, session, podcast] = await Promise.all([
    getT(),
    getCatalog(),
    getSession(),
    cfg.needsPodcast && podcastId ? getPodcast(podcastId) : Promise.resolve(null),
  ]);
  if (cfg.needsPodcast && (!podcast || podcast.isDemo || podcast.isPrivate)) redirect("/podcasty");
  // Kontynuacja: tylko dla zalogowanego z zakupem „Podcast + lekcja” z ostatnich 30 dni.
  const base = cfg.needsBase && session ? await getContinuationBase(session.user.id) : null;
  if (cfg.needsBase && session && !base) redirect("/podcasty?error=purchase.errNoContinuation");
  const item = catalog[product];
  const self = `/zakup/${product}${podcastId ? `?podcast=${encodeURIComponent(podcastId)}` : ""}`;

  return (
    <main>
      <h1>{t("purchase.title")}</h1>
      <article className="card">
        <h2>{item.name}</h2>
        {podcast && <p>{t("purchase.podcast", { title: pick(podcast.title) ?? "" })}</p>}
        <p>{item.description}</p>
        {base && (
          <p className="muted">
            {t("purchase.continuationCalc", {
              base: catalog.podcast_lesson.price,
              price: item.price,
              total: catalog.lesson_package.price,
              date: formatDate(base.expiresAt),
            })}
          </p>
        )}
        <p>
          <strong>{t("purchase.price", { price: item.price })}</strong>
        </p>
      </article>

      {error && (
        <p className="error" role="alert">
          {t(error)}
        </p>
      )}

      {session ? (
        <form method="post" action="/api/checkout" className="form">
          <input type="hidden" name="product" value={product} />
          {podcastId && <input type="hidden" name="podcastId" value={podcastId} />}
          <label className="check">
            <input type="checkbox" name="consent" required />
            <span>{t("purchase.consent")}</span>
          </label>
          <button type="submit">{t("purchase.submit")}</button>
        </form>
      ) : (
        <p>
          {t("purchase.loginRequired")} <Link href={`/logowanie?next=${encodeURIComponent(self)}`}>{t("nav.login")}</Link>{" "}
          · <Link href="/rejestracja">{t("nav.signup")}</Link>
        </p>
      )}
    </main>
  );
}
