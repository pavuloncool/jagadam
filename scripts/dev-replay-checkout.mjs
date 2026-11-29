#!/usr/bin/env node
// TYLKO lokalnie: Stripe CLI nie jest zalogowane, więc webhook ze Stripe nie dociera do localhost.
// Skrypt pobiera opłaconą sesję Checkout ze Stripe (sandbox) i wysyła ją jako podpisany event
// checkout.session.completed do http://localhost:3000/api/stripe/webhook.
// Event id jest stały dla sesji, więc ponowne uruchomienie sprawdza idempotencję (wynik „duplicate”).
// Użycie: node scripts/dev-replay-checkout.mjs [cs_test_…]   (bez argumentu: ostatnia opłacona sesja)
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";

const vars = Object.fromEntries(
  readFileSync(new URL("../.dev.vars", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
);
const KEY = vars.STRIPE_SECRET_KEY;
const SECRET = vars.STRIPE_WEBHOOK_SECRET;
if (!KEY?.startsWith("sk_test_") && !KEY?.startsWith("rk_test_")) throw new Error("Brak testowego STRIPE_SECRET_KEY w .dev.vars");
if (!SECRET) throw new Error("Brak STRIPE_WEBHOOK_SECRET w .dev.vars");
const TARGET = process.env.WEBHOOK_URL ?? "http://localhost:3000/api/stripe/webhook";

async function stripe(path) {
  const res = await fetch(`https://api.stripe.com/v1${path}`, { headers: { Authorization: `Bearer ${KEY}` } });
  if (!res.ok) throw new Error(`Stripe ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

let session;
if (process.argv[2]) {
  session = await stripe(`/checkout/sessions/${encodeURIComponent(process.argv[2])}`);
} else {
  const list = await stripe("/checkout/sessions?limit=20&status=complete");
  session = list.data.find((s) => s.payment_status === "paid" && s.metadata?.user_id);
  if (!session) throw new Error("Brak opłaconej sesji Checkout w ostatnich 20");
}
if (session.payment_status !== "paid") throw new Error(`Sesja ${session.id} nie jest opłacona (${session.payment_status})`);

const payload = JSON.stringify({
  id: `evt_local_${session.id}`,
  type: "checkout.session.completed",
  data: { object: session },
});
const t = Math.floor(Date.now() / 1000);
const v1 = createHmac("sha256", SECRET).update(`${t}.${payload}`).digest("hex");
const res = await fetch(TARGET, {
  method: "POST",
  headers: { "Content-Type": "application/json", "Stripe-Signature": `t=${t},v1=${v1}` },
  body: payload,
});
console.log(`${session.id} (${session.metadata.product}, ${session.amount_total / 100} zł) → ${res.status} ${await res.text()}`);
