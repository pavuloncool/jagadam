import { env } from "cloudflare:workers";
import { cookies, headers } from "next/headers";

/**
 * Tryb audytu UI (narzędzie dla właściciela, tools/audit-overlay). Włącza go admin przez
 * /api/audit/mode?on=1; ciasteczko jest podpisane, więc kursant go nie podrobi. Ciasteczko
 * zostaje po przelogowaniu na konto testowe (np. Julia), żeby oglądać audyt jej oczami.
 * Bez ważnego ciasteczka: brak skryptu nakładki i brak znaczników w tekstach.
 */
export const AUDIT_COOKIE = "jagadam_audit";
export const AUDIT_TTL_SEC = 8 * 60 * 60;

const enc = new TextEncoder();
let keyPromise: Promise<CryptoKey> | undefined;

// Osobny klucz wyprowadzony z BETTER_AUTH_SECRET (jak podpisy audio w lib/audio.ts).
function hmacKey() {
  keyPromise ??= (async () => {
    const base = await crypto.subtle.importKey("raw", enc.encode(env.BETTER_AUTH_SECRET), "HKDF", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: enc.encode("jagadam"), info: enc.encode("audit-mode-v1") },
      base,
      { name: "HMAC", hash: "SHA-256", length: 256 },
      false,
      ["sign", "verify"],
    );
  })();
  return keyPromise;
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Wartość ciasteczka: `<exp>.<hmac>`. */
export async function signAuditCookie(now = Date.now()) {
  const exp = Math.floor(now / 1000) + AUDIT_TTL_SEC;
  const sig = hex(await crypto.subtle.sign("HMAC", await hmacKey(), enc.encode(`audit\n${exp}`)));
  return `${exp}.${sig}`;
}

async function verifyAuditCookie(value: string | undefined) {
  if (!value) return false;
  const [expStr, sig] = value.split(".");
  const exp = Number(expStr);
  if (!Number.isInteger(exp) || exp < Date.now() / 1000 || !/^[0-9a-f]{64}$/.test(sig ?? "")) return false;
  const bytes = Uint8Array.from(sig.match(/../g)!.map((h) => parseInt(h, 16)));
  return crypto.subtle.verify("HMAC", await hmacKey(), bytes, enc.encode(`audit\n${exp}`));
}

/** Czy żądanie ma ważne ciasteczko trybu audytu. Poza żądaniem (cron, webhook) zawsze false. */
export async function isAuditMode() {
  try {
    return await verifyAuditCookie((await cookies()).get(AUDIT_COOKIE)?.value);
  } catch {
    return false;
  }
}

/**
 * Czy doklejać znaczniki kluczy do tekstów: tylko przy renderowaniu strony (HTML albo nawigacja RSC),
 * nigdy w server action ani w trasie API (tam teksty idą do e-maili, Stripe i bazy).
 */
export async function auditMarkersEnabled() {
  try {
    const h = await headers();
    // Akcja: przez JS z nagłówkiem akcji, bez JS jako formularz (multipart / urlencoded).
    if (h.get("x-rsc-action") || h.get("next-action")) return false;
    const type = h.get("content-type") ?? "";
    if (type.startsWith("multipart/form-data") || type.startsWith("application/x-www-form-urlencoded")) return false;
    // Strona: pełne ładowanie (text/html) albo nawigacja w aplikacji (text/x-component; nagłówka RSC
    // vinext nie przekazuje do headers()). Fetch do tras API wysyła */* albo application/json.
    const accept = h.get("accept") ?? "";
    const page = accept.includes("text/html") || accept.includes("text/x-component");
    return page && (await isAuditMode());
  } catch {
    return false;
  }
}

// Znacznik w formacie stega (jak @vercel/stega / Sanity): prefiks 4 × U+200B, potem każdy bajt
// JSON-a jako 4 niewidoczne cyfry o podstawie 4. Nakładka (tools/audit-overlay) dekoduje go z DOM.
const ZW = ["​", "‌", "‍", "﻿"];
const PREFIX = ZW[0].repeat(4);

/** Tekst + niewidoczny znacznik z kluczem Sanity. */
export function withAuditMarker(text: string, key: string) {
  let out = PREFIX;
  for (const b of enc.encode(JSON.stringify({ key }))) out += ZW[(b >> 6) & 3] + ZW[(b >> 4) & 3] + ZW[(b >> 2) & 3] + ZW[b & 3];
  return text + out;
}
