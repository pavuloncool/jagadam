import { env } from "cloudflare:workers";
import { getCurrentLegal, getProduct, getStrings, pick } from "@/lib/sanity";
import { getSession } from "@/lib/session";
import { OFFER_PRODUCT } from "@/lib/offers";
import LeadForm from "./LeadForm";
import { LEAD_FORM_KEYS } from "./keys";

/** Flow 5: zapytanie o „Podcasty i lekcje specjalnie dla Ciebie”. Konto nie jest potrzebne. */
export default async function CustomOfferPage() {
  const [s, product, privacy, session] = await Promise.all([
    getStrings([...LEAD_FORM_KEYS, "lead.title", "lead.intro"] as const),
    getProduct(OFFER_PRODUCT),
    getCurrentLegal("privacy", { fresh: true }),
    getSession(),
  ]);
  if (!privacy) throw new Error("Brak aktualnej polityki prywatności w Sanity");

  return (
    <main>
      <h1>{pick(product?.name) ?? s["lead.title"]}</h1>
      {product?.description && <p>{pick(product.description)}</p>}
      <p className="muted">{s["lead.intro"]}</p>
      <LeadForm
        siteKey={env.TURNSTILE_SITE_KEY}
        privacyVersion={privacy.version}
        labels={s}
        defaults={{ name: session?.user.name, email: session?.user.email }}
      />
    </main>
  );
}
