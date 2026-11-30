import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getCatalog } from "@/lib/catalog";
import { formatDate } from "@/lib/format";
import { PRODUCTS, isProductKey } from "@/lib/products";
import { getPodcastNumber } from "@/lib/podcastNumber";
import { env } from "cloudflare:workers";
import { getSellablePodcast, packageAvailability } from "@/lib/sale";
import { windowWeeks } from "@/lib/validity";
import CreditOption from "../../_components/CreditOption";
import PackageUnavailable from "../../_components/PackageUnavailable";
import { getT, pick } from "@/lib/sanity";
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
    cfg.needsPodcast && podcastId ? getSellablePodcast(podcastId) : Promise.resolve(null),
  ]);
  if (cfg.needsPodcast && !podcast) redirect("/podcasty?error=purchase.errNotForSale");
  // Podcast, który zalogowany kursant już ma: nie sprzedajemy go drugi raz (także z lekcją).
  if (session && podcast) {
    const owned = await env.DB.prepare("SELECT 1 FROM entitlements WHERE user_id = ? AND podcast_id = ?")
      .bind(session.user.id, podcast._id)
      .first();
    if (owned) redirect("/konto");
  }
  const avail = session ? await packageAvailability(session.user.id, cfg.picks) : ({ ok: true } as const);
  const item = catalog[product];
  const weeks = windowWeeks(product);
  const windowEnd = Math.floor(Date.now() / 1000) + weeks * 7 * 86400;
  const self = `/zakup/${product}${podcastId ? `?podcast=${encodeURIComponent(podcastId)}` : ""}`;

  return (
    <main>
      <h1>{t("purchase.title")}</h1>
      <article className="card">
        <h2>{item.name}</h2>
        {podcast && (
          <>
            <p>{t("purchase.podcast", { title: pick(podcast.title) ?? "" })}</p>
            <p className="muted">{t("podcast.id", { id: await getPodcastNumber(podcast._id) })}</p>
          </>
        )}
        <p>{item.description}</p>
        {cfg.lessons > 0 && <p className="muted">{t("purchase.window", { weeks, date: formatDate(windowEnd) })}</p>}
        <p>
          <strong>{t("purchase.price", { price: item.price })}</strong>
        </p>
      </article>

      {error && (
        <p className="error" role="alert">
          {t(error)}
        </p>
      )}

      {session && !avail.ok ? (
        <PackageUnavailable avail={avail} t={t} />
      ) : session ? (
        <form method="post" action="/api/checkout" className="form">
          <input type="hidden" name="product" value={product} />
          {podcastId && <input type="hidden" name="podcastId" value={podcastId} />}
          <label className="check">
            <input type="checkbox" name="consent" required />
            <span>{t(cfg.lessons > 0 ? "purchase.consent.lessons" : "purchase.consent.podcast")}</span>
          </label>
          <CreditOption userId={session.user.id} t={t} />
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
