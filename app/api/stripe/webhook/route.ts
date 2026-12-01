import { env } from "cloudflare:workers";
import { fulfillCheckout, handleDispute, releaseCheckout } from "@/lib/purchases";
import { refundCharge } from "@/lib/refunds";
import { verifyStripeSignature } from "@/lib/stripe";

type StripeEvent = { id: string; type: string; data: { object: never } };

/**
 * Jedyne miejsce, które nadaje dostęp po płatności. Strona sukcesu niczego nie nadaje.
 * Obsługiwane: checkout.session.completed, checkout.session.async_payment_succeeded, charge.refunded,
 * charge.dispute.created, charge.dispute.closed, checkout.session.expired, checkout.session.async_payment_failed
 * (cztery ostatnie trzeba dodać do endpointu w Stripe Dashboard).
 */
export async function POST(request: Request) {
  if (!env.STRIPE_WEBHOOK_SECRET) return new Response("not configured", { status: 500 });
  const payload = await request.text();
  const ok = await verifyStripeSignature(payload, request.headers.get("stripe-signature"), env.STRIPE_WEBHOOK_SECRET);
  if (!ok) return new Response("bad signature", { status: 400 });

  const event = JSON.parse(payload) as StripeEvent;
  let result: string;
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      result = await fulfillCheckout(event.id, event.type, event.data.object);
      break;
    case "checkout.session.expired":
    case "checkout.session.async_payment_failed":
      // Porzucona albo nieudana płatność: zwolnienie trzymanych terminów.
      result = await releaseCheckout(event.id, event.type, event.data.object);
      break;
    case "charge.refunded":
      result = await refundCharge(event.id, event.type, event.data.object);
      break;
    case "charge.dispute.created":
    case "charge.dispute.closed":
      result = await handleDispute(event.id, event.type, event.data.object);
      break;
    default:
      result = "ignored";
  }
  console.log(`[stripe] ${event.type} ${event.id}: ${result}`);
  return Response.json({ received: true, result });
}
