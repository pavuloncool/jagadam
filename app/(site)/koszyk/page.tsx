import Link from "next/link";
import { redirect } from "next/navigation";
import { getCart } from "@/lib/cart";
import { messageKey } from "@/lib/messages";
import { getPodcastNumbers } from "@/lib/podcastNumber";
import { getT, pick } from "@/lib/sanity";
import { getSession } from "@/lib/session";
import { hasLevel } from "@/lib/level";
import LevelRequired from "../_components/LevelRequired";
import { formatPLN } from "@/lib/stripe";
import CreditOption from "../_components/CreditOption";

/** Koszyk podcastów: pozycje, rabat ilościowy, cena za sztukę, suma, zgoda i płatność. */
export default async function CartPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/logowanie?next=%2Fkoszyk");
  const rawError = messageKey((await searchParams).error, ["purchase."]);
  const error = rawError === "purchase.errNoLevel" ? undefined : rawError;
  const [t, cart, levelOk] = await Promise.all([getT(), getCart(session.user.id), hasLevel(session.user.id)]);
  const numbers = await getPodcastNumbers(cart.podcasts.map((p) => p._id));
  const n = cart.podcasts.length;

  return (
    <main>
      <h1>{t("cart.title")}</h1>
      {error && (
        <p className="error" role="alert">
          {t(error)}
        </p>
      )}
      {n === 0 ? (
        <p className="muted">
          {t("cart.empty")} <Link href="/podcasty#dokup">{t("purchase.backToCatalog")}</Link>
        </p>
      ) : (
        <>
          <ul>
            {cart.podcasts.map((p) => (
              <li key={p._id}>
                {pick(p.title)} <small className="muted">· {p.level} · {t("podcast.id", { id: numbers.get(p._id) ?? p._id })}</small>{" "}
                <form method="post" action="/api/cart/remove" className="row">
                  <input type="hidden" name="podcastId" value={p._id} />
                  <button type="submit" className="link">
                    {t("cart.remove")}
                  </button>
                </form>
              </li>
            ))}
          </ul>
          <article className="card">
            <p>{t("cart.catalog", { n, price: formatPLN(cart.unit), total: formatPLN(cart.catalog) })}</p>
            {cart.discount > 0 && (
              <p>
                {t("cart.discount", {
                  percent: (cart.discount * 100).toLocaleString("pl-PL", { maximumFractionDigits: 2 }),
                  amount: formatPLN(cart.catalog - cart.total),
                })}
              </p>
            )}
            <p>
              <strong>{t("cart.total", { total: formatPLN(cart.total), perItem: formatPLN(cart.perItem) })}</strong>
            </p>
            <p className="muted">{t("cart.hint")}</p>
            <p>
              <Link href="/podcasty#dokup">{t("cart.continue")}</Link>
            </p>
          </article>
          {levelOk ? (
            <form method="post" action="/api/cart/checkout" className="form">
              <label className="check">
                <input type="checkbox" name="consent" required />
                <span>{t("purchase.consent.podcast")}</span>
              </label>
              <CreditOption userId={session.user.id} t={t} />
              <button type="submit">{t("purchase.submit")}</button>
            </form>
          ) : (
            <LevelRequired t={t} />
          )}
        </>
      )}
    </main>
  );
}
