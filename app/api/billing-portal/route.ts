import { getAuth } from "@/lib/auth";
import { getOrCreateCustomer, stripe } from "@/lib/stripe";

/** Przejście do Stripe Customer Portal (historia płatności, metody płatności). */
export async function POST(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return Response.redirect(new URL("/logowanie", request.url), 303);
  const customer = await getOrCreateCustomer(session.user);
  const portal = await stripe<{ url: string }>("POST", "/billing_portal/sessions", {
    customer,
    locale: "pl",
    return_url: new URL("/konto", request.url).toString(),
  });
  return Response.redirect(portal.url, 303);
}
