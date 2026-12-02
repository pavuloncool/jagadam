import Link from "next/link";
import { notFound } from "next/navigation";
import { getOfferByToken, isOfferToken, offerItems, offerPodcastIds, OFFER_PRODUCT } from "@/lib/offers";
import { getPodcasts, getProduct, getT, pick } from "@/lib/sanity";
import { messageKey, VERIFY_LINK_ERROR } from "@/lib/messages";
import { getSession } from "@/lib/session";
import { hasLevel } from "@/lib/level";
import LevelRequired from "../../_components/LevelRequired";
import { formatPLN } from "@/lib/stripe";
import CreditOption from "../../_components/CreditOption";

/**
 * Oferta indywidualna z linku w e-mailu. Płatność wymaga konta: niezalogowany dostaje
 * logowanie/rejestrację z powrotem na tę stronę, więc dostęp trafia na konto, z którego płaci.
 */
export default async function OfferPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { token } = await params;
  const { error: rawError } = await searchParams;
  const msg = messageKey(rawError, ["purchase."], VERIFY_LINK_ERROR);
  const error = msg === "purchase.errNoLevel" ? undefined : msg;
  if (!isOfferToken(token)) notFound();
  const offer = await getOfferByToken(token);
  if (!offer) notFound();

  const [t, session, product, podcasts] = await Promise.all([
    getT(),
    getSession(),
    getProduct(OFFER_PRODUCT),
    getPodcasts(offerPodcastIds(offer)),
  ]);
  const titles = new Map(podcasts.map((p) => [p._id, pick(p.title) ?? p._id]));
  const levelOk = session ? await hasLevel(session.user.id) : true;
  const self = `/oferta/${token}`;
  const otherAccount = !!session && !!offer.user_id && offer.user_id !== session.user.id;

  return (
    <main>
      <h1>{t("offer.title")}</h1>
      <article className="card">
        <h2>{pick(product?.name) ?? t("offer.title")}</h2>
        <ul>
          {offerItems(t, offer, titles).map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
        {offer.custom_podcasts > 0 && <p className="muted">{t("offer.customHint")}</p>}
        {offer.note && <p style={{ whiteSpace: "pre-line" }}>{offer.note}</p>}
        <p>
          <strong>{t("purchase.price", { price: formatPLN(offer.amount_pln) })}</strong>
        </p>
      </article>

      {error && (
        <p className="error" role="alert">
          {t(error)}
        </p>
      )}

      {offer.status === "paid" ? (
        <p className="notice">
          {t("offer.paid")} {session && offer.user_id === session.user.id && <Link href="/konto">{t("purchase.success.goAccount")}</Link>}
        </p>
      ) : offer.status !== "sent" ? (
        <p className="notice">{t("offer.inactive")}</p>
      ) : !session ? (
        <>
          <p>{t("offer.loginRequired", { email: offer.email })}</p>
          <p>
            <Link href={`/rejestracja?next=${encodeURIComponent(self)}`}>{t("nav.signup")}</Link> ·{" "}
            <Link href={`/logowanie?next=${encodeURIComponent(self)}`}>{t("nav.login")}</Link>
          </p>
        </>
      ) : otherAccount ? (
        <p className="error">{t("offer.errOtherAccount")}</p>
      ) : !levelOk ? (
        <LevelRequired t={t} />
      ) : (
        <form method="post" action="/api/offer/checkout" className="form">
          <input type="hidden" name="token" value={token} />
          {session.user.email.toLowerCase() !== offer.email.toLowerCase() && (
            <p className="muted">{t("offer.emailDiffers", { offer: offer.email, account: session.user.email })}</p>
          )}
          <label className="check">
            <input type="checkbox" name="consent" required />
            <span>{t(offer.lessons > 0 ? "purchase.consent.lessons" : "purchase.consent.podcast")}</span>
          </label>
          <CreditOption userId={session.user.id} t={t} />
          <button type="submit">{t("purchase.submit")}</button>
        </form>
      )}
    </main>
  );
}
