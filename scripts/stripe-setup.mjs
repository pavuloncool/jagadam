#!/usr/bin/env node
// Zakłada produkty i ceny MVP w Stripe (idempotentnie, po lookup_key) i wypisuje price_id
// do wpisania w wrangler.jsonc. Klucz czyta z .dev.vars (STRIPE_SECRET_KEY), nigdy go nie wypisuje.
// Użycie: node scripts/stripe-setup.mjs
import { readFileSync } from "node:fs";

const vars = Object.fromEntries(
  readFileSync(new URL("../.dev.vars", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
);
const KEY = vars.STRIPE_SECRET_KEY;
if (!KEY) throw new Error("Brak STRIPE_SECRET_KEY w .dev.vars");
if (!KEY.startsWith("sk_test_") && !KEY.startsWith("rk_test_")) throw new Error("To nie jest klucz testowy – przerywam.");

const PRODUCTS = [
  { lookup: "jagadam_podcast", env: "STRIPE_PRICE_PODCAST", name: "Podcast z biblioteki", amount: 4900 },
  { lookup: "jagadam_podcast_lesson_129", env: "STRIPE_PRICE_PODCAST_LESSON", name: "Podcast + lekcja 50'", amount: 12900 },
  { lookup: "jagadam_lesson_package_490", env: "STRIPE_PRICE_LESSON_PACKAGE", name: "Pakiet 4 × (podcast + lekcja 50')", amount: 49000 },
  { lookup: "jagadam_lesson_package8_940", env: "STRIPE_PRICE_LESSON_PACKAGE8", name: "Pakiet 8 × (podcast + lekcja 50')", amount: 94000 },
  { lookup: "jagadam_lesson_addon_80", env: "STRIPE_PRICE_LESSON_ADDON", name: "Lekcja 50' do podcastu", amount: 8000 },
];

// Ceny wycofane z oferty: archiwizowane (active=false), żeby nie dało się ich użyć.
// 1.12.2026: lekcja = jedno spotkanie 50', nowy cennik, bez Kontynuacji.
const ARCHIVED = [
  "jagadam_lesson_package",
  "jagadam_podcast_lesson",
  "jagadam_lesson_package_549",
  "jagadam_package_continuation",
];

async function api(method, path, params) {
  const body = params ? new URLSearchParams(params).toString() : undefined;
  const url = `https://api.stripe.com/v1${path}${method === "GET" && body ? `?${body}` : ""}`;
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: method === "POST" ? body : undefined,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${path}: ${json.error?.message ?? res.status}`);
  return json;
}

for (const p of PRODUCTS) {
  const found = await api("GET", "/prices", { "lookup_keys[]": p.lookup, active: "true" });
  let price = found.data[0];
  if (price && (price.unit_amount !== p.amount || price.currency !== "pln")) {
    throw new Error(`${p.lookup}: istnieje cena ${price.unit_amount} ${price.currency}, oczekiwano ${p.amount} pln`);
  }
  if (!price) {
    const product = await api("POST", "/products", { name: p.name, "metadata[app]": "jagadam" });
    price = await api("POST", "/prices", {
      product: product.id,
      currency: "pln",
      unit_amount: String(p.amount),
      lookup_key: p.lookup,
      "tax_behavior": "inclusive",
    });
    console.log(`utworzono ${p.lookup}`);
  }
  console.log(`${p.env}=${price.id}`);
}

for (const lookup of ARCHIVED) {
  const found = await api("GET", "/prices", { "lookup_keys[]": lookup, active: "true" });
  for (const price of found.data) {
    await api("POST", `/prices/${price.id}`, { active: "false" });
    console.log(`zarchiwizowano ${lookup} (${price.id})`);
  }
}
