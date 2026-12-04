import { env } from "cloudflare:workers";
import Link from "next/link";
import { getCatalog } from "@/lib/catalog";
import { messageKey, VERIFY_LINK_ERROR } from "@/lib/messages";
import { PACKAGES, PRODUCTS } from "@/lib/products";
import { getOnSaleIds, isSellable, packageAvailability, type PackageAvailability } from "@/lib/sale";
import PackageUnavailable from "../_components/PackageUnavailable";
import { getAllPodcasts, getT, pick } from "@/lib/sanity";
import { getSession } from "@/lib/session";
import { getUserLevel, type Level } from "@/lib/level";
import { withdrawLinks } from "@/lib/refunds";
import { bookablePodcasts } from "@/lib/lessonScope";
import ConfirmBox from "../../_components/ConfirmBox";

/** Cel przycisku przy podcaście z innego poziomu niż poziom kursanta (`?poziom=<id>&cel=…`). */
const TARGETS = ["buy", "cart", "lesson"] as const;
type Target = (typeof TARGETS)[number];

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string; poziom?: string; cel?: string }>;
}) {
  const params = await searchParams;
  const ok = messageKey(params.ok, ["catalog."]);
  const error = messageKey(params.error, ["purchase."], VERIFY_LINK_ERROR);
  const [t, catalog, podcasts, session, onSale] = await Promise.all([
    getT(),
    getCatalog(),
    getAllPodcasts(),
    getSession(),
    getOnSaleIds(),
  ]);

  const owned = new Set<string>();
  const avail: Record<string, PackageAvailability> = {};
  const inCart = new Set<string>();
  let myLevel: Level | null = null;
  let withdraw = new Map<string, { href: string; label: string }[]>();
  if (session) {
    withdraw = await withdrawLinks(session.user.id, t);
    myLevel = (await getUserLevel(session.user.id)).level;
    const [ents] = await Promise.all([
      env.DB.prepare("SELECT podcast_id FROM entitlements WHERE user_id = ?")
        .bind(session.user.id)
        .all<{ podcast_id: string }>(),
    ]);
    ents.results.forEach((r) => owned.add(r.podcast_id));
    const cart = await env.DB.prepare("SELECT podcast_id FROM cart_items WHERE user_id = ?")
      .bind(session.user.id)
      .all<{ podcast_id: string }>();
    cart.results.forEach((r) => inCart.add(r.podcast_id));
    for (const k of PACKAGES) avail[k] = await packageAvailability(session.user.id, PRODUCTS[k].picks);
  }
  // Posiadane podcasty (bez demo, także na zamówienie) tylko do słuchania; sprzedaż osobno w „Dokup”.
  const yours = podcasts.filter((p) => owned.has(p._id) && !p.isDemo);
  // W sprzedaży tylko podcasty wystawione przez admina (lib/sale.ts).
  const forSale = podcasts.filter((p) => isSellable(p, onSale) && !owned.has(p._id));
  const hasStuff = yours.length > 0;
  // Wolna lekcja pasuje do podcastu → „Umów lekcję” zamiast „Dokup lekcję”.
  const bookable = session ? await bookablePodcasts(session.user.id, yours.map((p) => p._id)) : new Set<string>();
  // Najpierw podcasty z poziomu kursanta, potem pozostałe (kupić można każdy, z ostrzeżeniem).
  const mine = myLevel ? forSale.filter((p) => p.level === myLevel) : forSale;
  const other = myLevel ? forSale.filter((p) => p.level !== myLevel) : [];
  const confirmTarget = TARGETS.find((x) => x === params.cel);
  const confirmId = confirmTarget ? params.poziom : undefined;

  const card = (p: (typeof forSale)[number], warn: boolean) => {
    const id = encodeURIComponent(p._id);
    const q = `?podcast=${id}`;
    const href: Record<Target, string> = {
      buy: `/zakup/podcast${q}`,
      cart: "",
      lesson: `/zakup/podcast_lesson${q}`,
    };
    const ask = (x: Target) => `/podcasty?poziom=${id}&cel=${x}#p-${id}`;
    const cartLabel = t(inCart.has(p._id) ? "catalog.inCart" : "catalog.addToCart");
    return (
      <article key={p._id} id={`p-${p._id}`} className="card">
        <h3>
          {pick(p.title)} {p.level && <small className="muted">· {p.level}</small>}
        </h3>
        {p.topic && <p className="muted">{pick(p.topic)}</p>}
        {p.description && <p>{pick(p.description)}</p>}
        {warn && confirmId === p._id && confirmTarget ? (
          <ConfirmBox
            message={t("catalog.confirmOtherLevel", { level: p.level ?? "", mine: myLevel ?? "" })}
            confirmLabel={t("common.confirm")}
            cancelLabel={t("catalog.confirmBack")}
            cancelHref={`/podcasty#p-${id}`}
            {...(confirmTarget === "cart" ? { action: "/api/cart/add" } : { confirmHref: href[confirmTarget] })}
          >
            <input type="hidden" name="podcastId" value={p._id} />
          </ConfirmBox>
        ) : (
          <div className="row">
            <Link className="button" href={warn ? ask("buy") : href.buy}>
              {t("catalog.buy", { price: catalog.podcast.price })}
            </Link>
            {session &&
              (warn && !inCart.has(p._id) ? (
                <Link className="button" href={ask("cart")}>
                  {cartLabel}
                </Link>
              ) : (
                <form method="post" action="/api/cart/add">
                  <input type="hidden" name="podcastId" value={p._id} />
                  <button type="submit">{cartLabel}</button>
                </form>
              ))}
            <Link className="button" href={warn ? ask("lesson") : href.lesson}>
              {t("catalog.buyWithLesson", { price: catalog.podcast_lesson.price })}
            </Link>
          </div>
        )}
      </article>
    );
  };

  return (
    <main>
      <h1>{t("catalog.title")}</h1>
      <p>{t("catalog.intro")}</p>

      {ok && <p className="notice">{t(ok)}</p>}
      {inCart.size > 0 && (
        <p className="notice">
          <Link href="/koszyk">{t("catalog.cartLink", { n: inCart.size })}</Link>
        </p>
      )}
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
                </Link>{" "}
                {bookable.has(p._id) ? (
                  <Link className="button" href={`/konto/termin?podcast=${encodeURIComponent(p._id)}`}>
                    {t("account.booking.book")}
                  </Link>
                ) : (
                  <Link className="button" href={`/zakup/lesson_addon?podcast=${encodeURIComponent(p._id)}`}>
                    {t("catalog.addLesson")}
                  </Link>
                )}
                {(withdraw.get(p._id) ?? []).map((w) => (
                  <span key={w.href}>
                    {" "}
                    <Link className="button" href={w.href}>
                      {w.label}
                    </Link>
                  </span>
                ))}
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

        {PACKAGES.map((k) => {
          const pkg = catalog[k];
          const av = avail[k] ?? { ok: true };
          return (
            <article key={k} className="card">
              <h2>{pkg.name}</h2>
              <p>{pkg.description}</p>
              {av.ok ? (
                <Link className="button" href={`/zakup/${k}`}>
                  {t("catalog.packageCta", { price: pkg.price })}
                </Link>
              ) : (
                <PackageUnavailable avail={av} t={t} />
              )}
            </article>
          );
        })}

        {forSale.length === 0 && <p className="muted">{t(yours.length > 0 ? "catalog.allOwned" : "catalog.empty")}</p>}
        {myLevel && mine.length > 0 && <h2>{t("catalog.levelMine", { level: myLevel })}</h2>}
        {mine.map((p) => card(p, false))}
        {other.length > 0 && <h2>{t("catalog.levelOther")}</h2>}
        {other.map((p) => card(p, true))}
      </section>
    </main>
  );
}
