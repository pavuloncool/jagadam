import { env, waitUntil } from "cloudflare:workers";
import { getBooking, reportBase, reportWindowSec, restoreLesson } from "@/lib/bookings";
import { recordEvent } from "@/lib/lessonEvents";
import { sendTemplateEmail } from "@/lib/email";
import { formatDate, formatDateTime } from "@/lib/format";
import { formatMeeting } from "@/lib/lessons";
import { podcastLabels } from "@/lib/ownedPodcasts";
import { getUser, productName } from "@/lib/purchases";
import { getT } from "@/lib/sanity";
import { formatPLN } from "@/lib/stripe";

/**
 * Zgłoszenia kursantów z terminem odpowiedzi CLAIM_RESPONSE_DAYS (decyzje właściciela 3.12.2026):
 * - lesson: „lekcja się nie odbyła” w REPORT_WINDOW_HOURS od rozliczenia; uznanie = lekcja wraca do salda;
 * - complaint: reklamacja (kursant w „Moje konto” albo lektor wpisuje zgłoszenie z e-maila / telefonu);
 * - goodwill: wniosek o zwrot z dobrej woli do GOODWILL_DAYS od płatności; uznanie = zwrot „z mojej winy” w karcie
 *   kursanta (kwota od lektora);
 * - refund: zwrot po odwołaniu lekcji, którego system nie zrobił sam (oferta, zakup do weryfikacji, spór).
 * Każde nowe zgłoszenie: e-mail do kontakt@ i potwierdzenie do kursanta. 3 dni przed terminem odpowiedzi: alert do kontakt@.
 */

export type ClaimKind = "lesson" | "complaint" | "goodwill" | "refund";
export const CLAIM_KINDS: ClaimKind[] = ["lesson", "complaint", "goodwill", "refund"];

export type Claim = {
  id: number;
  user_id: string;
  kind: ClaimKind;
  booking_id: number | null;
  purchase_id: number | null;
  message: string | null;
  status: "open" | "accepted" | "rejected";
  created_at: number;
  due_at: number;
  decided_at: number | null;
  decision_note: string | null;
};

const DAY = 86400;
const responseSec = () => (Number(env.CLAIM_RESPONSE_DAYS) || 14) * DAY;
export const goodwillSec = () => (Number(env.GOODWILL_DAYS) || 28) * DAY;
const url = (path: string) => `${env.BETTER_AUTH_URL}${path}`;
const log = (e: unknown) => console.error("[claims]", e);
const MAX_MESSAGE = 2000;

/**
 * Nowe zgłoszenie. Jedno otwarte zgłoszenie danego rodzaju na lekcję / zakup (podwójne kliknięcie nic nie dubluje).
 * Zwraca id albo null (duplikat).
 */
export async function openClaim(c: {
  userId: string;
  kind: ClaimKind;
  bookingId?: number | null;
  purchaseId?: number | null;
  message: string | null;
  byAdmin?: boolean;
}): Promise<number | null> {
  const message = c.message?.trim().slice(0, MAX_MESSAGE) || null;
  const row = await env.DB.prepare(
    `INSERT INTO claims (user_id, kind, booking_id, purchase_id, message, due_at)
     SELECT ?1, ?2, ?3, ?4, ?5, unixepoch() + ?6
     WHERE NOT EXISTS (SELECT 1 FROM claims WHERE user_id = ?1 AND kind = ?2 AND status = 'open'
                       AND booking_id IS ?3 AND purchase_id IS ?4)
     ON CONFLICT DO NOTHING
     RETURNING id`,
  )
    .bind(c.userId, c.kind, c.bookingId ?? null, c.purchaseId ?? null, message, responseSec())
    .first<{ id: number }>();
  if (!row) return null;
  if (c.kind === "lesson" && c.bookingId) {
    await recordEvent({
      bookingId: c.bookingId,
      userId: c.userId,
      kind: "claim_opened",
      actor: c.byAdmin ? "admin" : "student",
      actorUserId: c.byAdmin ? null : c.userId,
      note: `claim:${row.id}`,
    });
  }
  waitUntil(notifyNew(row.id, !!c.byAdmin).catch(log));
  return row.id;
}

/**
 * Zgłoszenie dotyczące jednej lekcji: rozliczonej („lekcja się nie odbyła”) albo przepadłej („lekcja się odbyła,
 * a zapisano przepadek/nieobecność”). Okno REPORT_WINDOW_HOURS od rozliczenia albo od przepadku (`reportBase`).
 * Jedno zgłoszenie na rezerwację (indeks claims_lesson_once_idx).
 */
export async function reportLesson(userId: string, bookingId: number, message: string | null) {
  const b = await getBooking(bookingId);
  const base = b ? reportBase(b) : null;
  if (!b || b.user_id !== userId || !base) return "none" as const;
  if (Date.now() / 1000 > base + reportWindowSec()) return "late" as const;
  const id = await openClaim({ userId, kind: "lesson", bookingId, purchaseId: b.purchase_id, message });
  return id ? ("done" as const) : ("duplicate" as const);
}

/** Zakupy, przy których kursant może złożyć wniosek o zwrot z dobrej woli (GOODWILL_DAYS od płatności). */
export async function goodwillPurchases(userId: string) {
  const { results } = await env.DB.prepare(
    `SELECT id, product_type, created_at, amount_pln FROM purchases
     WHERE user_id = ? AND status = 'paid' AND dispute_status IS NULL AND amount_pln > refunded_amount
       AND created_at > unixepoch() - ?
       AND NOT EXISTS (SELECT 1 FROM claims c WHERE c.purchase_id = purchases.id AND c.kind = 'goodwill')
     ORDER BY created_at DESC`,
  )
    .bind(userId, goodwillSec())
    .all<{ id: number; product_type: string; created_at: number; amount_pln: number }>();
  return results;
}

export async function requestGoodwill(userId: string, purchaseId: number, message: string | null) {
  if (!(await goodwillPurchases(userId)).some((p) => p.id === purchaseId)) return "none" as const;
  if (!message?.trim()) return "invalid" as const;
  const id = await openClaim({ userId, kind: "goodwill", purchaseId, message });
  return id ? ("done" as const) : ("duplicate" as const);
}

/**
 * Decyzja lektora. Uznane „lekcja się nie odbyła” przywraca lekcję do salda (restoreLesson). Zwrot pieniędzy
 * (goodwill, refund, reklamacja) lektor robi przyciskiem „Zwrot z mojej winy” w karcie kursanta, a tu zamyka sprawę.
 * Kursant dostaje e-mail z decyzją i uzasadnieniem.
 */
export async function decideClaim(id: number, accept: boolean, note: string | null, adminId?: string) {
  const c = await env.DB.prepare("SELECT * FROM claims WHERE id = ?").bind(id).first<Claim>();
  if (!c || c.status !== "open") return false;
  const res = await env.DB.prepare(
    "UPDATE claims SET status = ?, decided_at = unixepoch(), decision_note = ? WHERE id = ? AND status = 'open'",
  )
    .bind(accept ? "accepted" : "rejected", note?.trim().slice(0, MAX_MESSAGE) || null, id)
    .run();
  if (res.meta.changes !== 1) return false;
  if (c.kind === "lesson" && c.booking_id) {
    await recordEvent({
      bookingId: c.booking_id,
      userId: c.user_id,
      kind: accept ? "claim_accepted" : "claim_rejected",
      actor: "admin",
      actorUserId: adminId,
      note: `claim:${id}`,
    });
    if (accept) await restoreLesson(c.booking_id, { silent: true, actorUserId: adminId, note: `claim:${id}` });
  }
  waitUntil(notifyDecision(c, accept, note).catch(log));
  return true;
}

export async function listClaims(filter: { userId?: string; status?: "open" | "closed" }) {
  const where: string[] = [];
  const binds: (string | number)[] = [];
  if (filter.userId) {
    where.push("c.user_id = ?");
    binds.push(filter.userId);
  }
  if (filter.status === "open") where.push("c.status = 'open'");
  if (filter.status === "closed") where.push("c.status != 'open'");
  const { results } = await env.DB.prepare(
    `SELECT c.*, u.name, u.email, r.meeting1_at, r.status AS booking_status, r.podcast_id, p.product_type, p.created_at AS purchase_at, p.amount_pln
     FROM claims c JOIN users u ON u.id = c.user_id
     LEFT JOIN lesson_requests r ON r.id = c.booking_id
     LEFT JOIN purchases p ON p.id = c.purchase_id
     ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     ORDER BY c.status != 'open', c.due_at, c.id DESC LIMIT 200`,
  )
    .bind(...binds)
    .all<
      Claim & {
        name: string;
        email: string;
        meeting1_at: string | null;
        booking_status: string | null;
        podcast_id: string | null;
        product_type: string | null;
        purchase_at: number | null;
        amount_pln: number | null;
      }
    >();
  return results;
}

export async function openClaimsCount() {
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM claims WHERE status = 'open'").first<{ n: number }>();
  return row?.n ?? 0;
}

/** Cron: alert do kontakt@, gdy do terminu odpowiedzi zostały ≤ 3 dni (raz na zgłoszenie). */
export async function claimsCron() {
  const { results } = await env.DB.prepare(
    `UPDATE claims SET alerted_at = unixepoch()
     WHERE status = 'open' AND alerted_at IS NULL AND due_at - unixepoch() <= 3 * 86400
     RETURNING id`,
  ).all<{ id: number }>();
  for (const { id } of results) await notifyAlert(id).catch(log);
  return { alerted: results.length };
}

// --- E-maile ------------------------------------------------------------------------------

async function claimVars(c: Claim) {
  const user = await getUser(c.user_id);
  const b = c.booking_id ? await getBooking(c.booking_id) : null;
  const t = await getT();
  const podcast = b?.podcast_id ? ((await podcastLabels([b.podcast_id])).get(b.podcast_id) ?? b.podcast_id) : "—";
  const p = c.purchase_id
    ? await env.DB.prepare("SELECT product_type, created_at, amount_pln FROM purchases WHERE id = ?")
        .bind(c.purchase_id)
        .first<{ product_type: string; created_at: number; amount_pln: number }>()
    : null;
  return {
    user,
    vars: {
      name: user?.name ?? c.user_id,
      email: user?.email ?? "",
      kind: c.kind,
      lesson: b?.meeting1_at ? formatMeeting(b.meeting1_at) : "—",
      podcast,
      lessonStatus: b && ["done", "forfeited"].includes(b.status) ? t(`history.status.${b.status}`) : "—",
      purchase: p ? `${await productName(p.product_type)}, ${formatDate(p.created_at)}, ${formatPLN(p.amount_pln)}` : "—",
      message: c.message ?? "—",
      due: formatDateTime(c.due_at),
      created: formatDateTime(c.created_at),
      url: url(`/admin/zgloszenia#zgloszenie-${c.id}`),
    } as Record<string, string | number>,
  };
}

async function notifyNew(id: number, byAdmin: boolean) {
  const c = await env.DB.prepare("SELECT * FROM claims WHERE id = ?").bind(id).first<Claim>();
  if (!c) return;
  const { user, vars } = await claimVars(c);
  if (!byAdmin) await sendTemplateEmail(`claim.admin.${c.kind}`, env.CONTACT_EMAIL, vars, undefined, user?.email);
  if (user) await sendTemplateEmail(`claim.received.${c.kind}`, user.email, { ...vars, url: url("/konto") });
}

async function notifyAlert(id: number) {
  const c = await env.DB.prepare("SELECT * FROM claims WHERE id = ?").bind(id).first<Claim>();
  if (!c) return;
  const { user, vars } = await claimVars(c);
  await sendTemplateEmail("admin.claimDue", env.CONTACT_EMAIL, vars, undefined, user?.email);
}

async function notifyDecision(c: Claim, accept: boolean, note: string | null) {
  const { user, vars } = await claimVars(c);
  if (!user) return;
  await sendTemplateEmail(accept ? "claim.accepted" : "claim.rejected", user.email, {
    ...vars,
    note: note?.trim() || "—",
    url: url("/konto"),
  });
}
