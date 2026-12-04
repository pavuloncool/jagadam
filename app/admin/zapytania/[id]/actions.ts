"use server";

import { env } from "cloudflare:workers";
import { expiresSql, VALIDITY_MONTHS } from "@/lib/validity";
import { redirect } from "next/navigation";
import { assertAdmin } from "@/lib/admin";
import { sendTemplateEmail } from "@/lib/email";
import {
  DELIVERED_COUNT_SQL,
  getOffer,
  LEAD_MAX_COUNT,
  newOfferToken,
  offerItems,
  offerPodcastIds,
  offerUrl,
  type Lead,
  type Offer,
} from "@/lib/offers";
import { getOnSaleIds, isOfferable } from "@/lib/sale";
import { getAllPodcasts, getPodcast, getPodcasts, getT, pick } from "@/lib/sanity";
import { formatPLN } from "@/lib/stripe";

const back = (leadId: number, params: Record<string, string>) =>
  `/admin/zapytania/${leadId}?${new URLSearchParams(params)}`;
const backTo = back;

/** Stripe przyjmuje płatności w PLN od 2 zł. */
const MIN_AMOUNT = 200;
const MAX_AMOUNT = 10_000_00;

/** „1 234,50” → 123450 groszy. */
function parseAmount(v: FormDataEntryValue | null) {
  const s = String(v ?? "").replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const grosze = Math.round(Number(s) * 100);
  return grosze >= MIN_AMOUNT && grosze <= MAX_AMOUNT ? grosze : null;
}

function parseCount(v: FormDataEntryValue | null) {
  const n = Number(v ?? 0);
  return Number.isInteger(n) && n >= 0 && n <= LEAD_MAX_COUNT ? n : null;
}

async function sendOfferEmail(offer: Offer, name: string) {
  const [t, podcasts] = await Promise.all([getT(), getPodcasts(offerPodcastIds(offer))]);
  const titles = new Map(podcasts.map((p) => [p._id, pick(p.title) ?? p._id]));
  await sendTemplateEmail(
    "offer.sent",
    offer.email,
    {
      name,
      items: offerItems(t, offer, titles).map((i) => `– ${i}`).join("\n"),
      price: formatPLN(offer.amount_pln),
      note: offer.note ?? "",
      url: offerUrl(offer.token),
    },
    undefined,
    env.CONTACT_EMAIL,
  );
}

/**
 * Nowa oferta do zapytania: cena + co nadaje (lekcje, istniejące podcasty, podcasty do przygotowania).
 * Wcześniejsze nieopłacone oferty tego zapytania są anulowane, żeby aktywna była jedna cena.
 */
export async function createOffer(leadId: number, form: FormData) {
  await assertAdmin();
  const lead = await env.DB.prepare("SELECT * FROM leads WHERE id = ?").bind(leadId).first<Lead>();
  if (!lead) redirect("/admin/zapytania");

  const amount = parseAmount(form.get("amount"));
  const lessons = parseCount(form.get("lessons"));
  const custom = parseCount(form.get("custom"));
  // Ważność lekcji z oferty (miesiące); domyślnie jak w cenniku (lib/validity.ts).
  const validity = Number(form.get("validity") ?? VALIDITY_MONTHS);
  if (!Number.isInteger(validity) || validity < 1 || validity > 24) redirect(back(leadId, { error: "admin.offer.errValidity" }));
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const note = String(form.get("note") ?? "").trim().slice(0, 2000);
  if (amount === null) redirect(back(leadId, { error: "admin.offer.errAmount" }));
  if (lessons === null || custom === null) redirect(back(leadId, { error: "admin.offer.errCounts" }));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) redirect(back(leadId, { error: "admin.offer.errEmail" }));

  const [all, onSale] = await Promise.all([getAllPodcasts(), getOnSaleIds()]);
  const valid = new Set(all.filter((p) => isOfferable(p, onSale)).map((p) => p._id));
  const podcastIds = [...new Set(form.getAll("podcastId").map(String))].filter((id) => valid.has(id));
  if (lessons + custom + podcastIds.length === 0) redirect(back(leadId, { error: "admin.offer.errEmpty" }));

  const token = newOfferToken();
  await env.DB.batch([
    env.DB.prepare("UPDATE offers SET status = 'cancelled' WHERE lead_id = ? AND status = 'sent'").bind(leadId),
    env.DB.prepare(
      `INSERT INTO offers (lead_id, token, email, amount_pln, lessons, podcast_ids, custom_podcasts, note, validity_months)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(leadId, token, email, amount, lessons, JSON.stringify(podcastIds), custom, note || null, validity),
    env.DB.prepare("UPDATE leads SET status = 'offer_sent' WHERE id = ? AND status != 'paid'").bind(leadId),
  ]);
  const offer = await env.DB.prepare("SELECT * FROM offers WHERE token = ?").bind(token).first<Offer>();
  try {
    await sendOfferEmail(offer!, lead.name ?? "");
  } catch (e) {
    console.error("[offer] e-mail", e);
    redirect(back(leadId, { error: "admin.offer.errSend" }));
  }
  redirect(back(leadId, { ok: "admin.offer.sent" }));
}

export async function resendOffer(leadId: number, offerId: number) {
  await assertAdmin();
  const offer = await getOffer(offerId);
  if (!offer || offer.lead_id !== leadId || offer.status !== "sent") redirect(back(leadId, {}));
  const lead = await env.DB.prepare("SELECT name FROM leads WHERE id = ?").bind(leadId).first<{ name: string | null }>();
  try {
    await sendOfferEmail(offer, lead?.name ?? "");
  } catch (e) {
    console.error("[offer] e-mail", e);
    redirect(back(leadId, { error: "admin.offer.errSend" }));
  }
  redirect(back(leadId, { ok: "admin.offer.sent" }));
}

/** Anulowana oferta: link przestaje działać (sesja Checkout otwarta wcześniej trafi do weryfikacji). */
export async function cancelOffer(leadId: number, offerId: number) {
  await assertAdmin();
  await env.DB.batch([
    env.DB.prepare("UPDATE offers SET status = 'cancelled' WHERE id = ? AND lead_id = ? AND status = 'sent'").bind(
      offerId,
      leadId,
    ),
    env.DB.prepare(
      `UPDATE leads SET status = 'new' WHERE id = ? AND status = 'offer_sent'
         AND NOT EXISTS (SELECT 1 FROM offers WHERE lead_id = ? AND status = 'sent')`,
    ).bind(leadId, leadId),
  ]);
  redirect(back(leadId, { ok: "admin.offer.cancelled" }));
}

/** Zamknięcie zapytania bez oferty (albo ponowne otwarcie). */
export async function setLeadClosed(leadId: number, closed: boolean) {
  await assertAdmin();
  await env.DB.prepare(
    closed
      ? "UPDATE leads SET status = 'closed' WHERE id = ? AND status IN ('new', 'offer_sent')"
      : `UPDATE leads SET status = 'new' WHERE id = ? AND status = 'closed'`,
  )
    .bind(leadId)
    .run();
  redirect(back(leadId, {}));
}

/**
 * Podcast przygotowany na zamówienie → dostęp na koncie kursanta, przypięty do opłaconego zakupu
 * (zwrot pieniędzy go cofnie). E-mail „Twój podcast jest gotowy”.
 */
export async function assignOfferPodcast(leadId: number, offerId: number, form: FormData) {
  await assertAdmin();
  // Komunikat wraca do ramki tej oferty (param `offer`), nie na górę strony.
  const back = (id: number, p: Record<string, string>) => backTo(id, { ...p, offer: String(offerId) });
  const offer = await getOffer(offerId);
  if (!offer || offer.lead_id !== leadId || offer.status !== "paid" || !offer.purchase_id || !offer.user_id) {
    redirect(back(leadId, { error: "admin.offer.errNotPaid" }));
  }
  const podcastId = String(form.get("podcastId") ?? "");
  const podcast = podcastId ? await getPodcast(podcastId, { fresh: true }) : null;
  if (!podcast || podcast.isDemo) redirect(back(leadId, { error: "admin.gift.errPodcast" }));

  const delivered = await env.DB.prepare(`SELECT ${DELIVERED_COUNT_SQL} AS n FROM offers o WHERE o.id = ?`)
    .bind(offer.id)
    .first<{ n: number }>();
  if ((delivered?.n ?? 0) >= offer.custom_podcasts) redirect(back(leadId, { error: "admin.offer.errAllDelivered" }));

  const res = await env.DB.prepare(
    `INSERT INTO entitlements (user_id, podcast_id, source, purchase_id) VALUES (?, ?, 'purchase', ?)
     ON CONFLICT(user_id, podcast_id) DO UPDATE SET source = 'purchase', purchase_id = excluded.purchase_id
     WHERE entitlements.source != 'purchase'`,
  )
    .bind(offer.user_id, podcastId, offer.purchase_id)
    .run();
  if (res.meta.changes !== 1) redirect(back(leadId, { error: "admin.offer.errOwned" }));

  // Pierwszy dostarczony podcast startuje okno lekcji z oferty (transza czekała ze znacznikiem WINDOW_PENDING).
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE lesson_grants SET expires_at = ${expiresSql(offer.validity_months || VALIDITY_MONTHS)}
       WHERE purchase_id = ? AND expires_at >= 4000000000`,
    ).bind(offer.purchase_id),
    env.DB.prepare("UPDATE offers SET window_started_at = unixepoch() WHERE id = ? AND window_started_at IS NULL").bind(offer.id),
  ]);

  const user = await env.DB.prepare("SELECT name, email FROM users WHERE id = ?")
    .bind(offer.user_id)
    .first<{ name: string; email: string }>();
  if (user) {
    await sendTemplateEmail(
      "offer.podcastReady",
      user.email,
      { name: user.name, title: pick(podcast.title) ?? "", url: `${env.BETTER_AUTH_URL}/podcast/${podcastId}` },
      undefined,
      env.CONTACT_EMAIL,
    ).catch((e) => console.error("[offer] e-mail", e));
  }
  redirect(back(leadId, { ok: "admin.offer.assigned" }));
}
