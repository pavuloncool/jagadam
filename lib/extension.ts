import { env, waitUntil } from "cloudflare:workers";
import { sendTemplateEmail } from "@/lib/email";
import { formatDate } from "@/lib/format";
import { getUser, productName } from "@/lib/purchases";
import { allocateGrants, windowPending } from "@/lib/validity";

/**
 * Przedłużenie okna zakupu na prośbę kursanta (decyzje właściciela 3.12.2026, „model znany z siłowni”):
 * o EXTENSION_WEEKS (2), całego zakupu (wszystkie transze lesson_grants z jego purchase_id), najwyżej raz na
 * EXTENSION_COOLDOWN_WEEKS (12) od poprzedniego przedłużenia tego zakupu, tylko póki okno trwa i zostały lekcje
 * do umówienia. Tylko zakupy (bez ofert indywidualnych i prezentów). Wstrzymanie okna z winy Jagadam
 * (pauseWindow w lib/calendar.ts) nie liczy się do limitu.
 */

const WEEK = 7 * 86400;
export const extensionSec = () => (Number(env.EXTENSION_WEEKS) || 2) * WEEK;
const cooldownSec = () => (Number(env.EXTENSION_COOLDOWN_WEEKS) || 12) * WEEK;

export type ExtensionState = {
  purchaseId: number;
  productType: string;
  createdAt: number;
  /** Koniec okna zakupu (najpóźniejsza ważna transza). */
  windowEnd: number;
  /** Lekcje zakupu jeszcze do umówienia. */
  free: number;
  /** Od kiedy znów można przedłużyć (0 = teraz). */
  availableAt: number;
  canExtend: boolean;
};

/** Zakupy kursanta z trwającym oknem i lekcjami do umówienia, z informacją o możliwości przedłużenia. */
export async function listExtensions(userId: string): Promise<ExtensionState[]> {
  const now = Math.floor(Date.now() / 1000);
  const [{ results }, grants] = await Promise.all([
    env.DB.prepare(
      `SELECT id, product_type, created_at, extended_at FROM purchases
       WHERE user_id = ? AND status = 'paid' AND product_type != 'custom_offer' AND lessons_granted > 0`,
    )
      .bind(userId)
      .all<{ id: number; product_type: string; created_at: number; extended_at: number | null }>(),
    allocateGrants(env.DB, userId),
  ]);
  const out: ExtensionState[] = [];
  for (const p of results) {
    const own = grants.filter((g) => g.purchase_id === p.id && g.expires_at > now && !windowPending(g.expires_at));
    const free = own.reduce((s, g) => s + g.free, 0);
    if (own.length === 0 || free === 0) continue;
    const availableAt = p.extended_at ? p.extended_at + cooldownSec() : 0;
    out.push({
      purchaseId: p.id,
      productType: p.product_type,
      createdAt: p.created_at,
      windowEnd: Math.max(...own.map((g) => g.expires_at)),
      free,
      availableAt: availableAt > now ? availableAt : 0,
      canExtend: availableAt <= now,
    });
  }
  return out;
}

/** Przedłużenie: transze zakupu + EXTENSION_WEEKS, extended_at, wpis „extended” w historii, e-mail. */
export async function extendPurchase(userId: string, purchaseId: number) {
  const state = (await listExtensions(userId)).find((x) => x.purchaseId === purchaseId);
  if (!state?.canExtend) return false;
  const add = extensionSec();
  const [mark] = await env.DB.batch([
    // Warunek limitu jeszcze raz w SQL (podwójne kliknięcie): tylko jedno przedłużenie przechodzi.
    env.DB.prepare(
      `UPDATE purchases SET extended_at = unixepoch()
       WHERE id = ? AND user_id = ? AND (extended_at IS NULL OR extended_at + ? <= unixepoch())`,
    ).bind(purchaseId, userId, cooldownSec()),
    env.DB.prepare(
      `UPDATE lesson_grants SET expires_at = expires_at + ?
       WHERE purchase_id = ? AND user_id = ? AND qty > expired AND expires_at > unixepoch() AND changes() = 1`,
    ).bind(add, purchaseId, userId),
    env.DB.prepare(
      `INSERT INTO lesson_ledger (user_id, kind, purchase_id)
       SELECT ?, 'extended', ? WHERE (SELECT extended_at FROM purchases WHERE id = ?) >= unixepoch() - 5`,
    ).bind(userId, purchaseId, purchaseId),
  ]);
  if (mark.meta.changes !== 1) return false;
  const newEnd = state.windowEnd + add;
  waitUntil(
    (async () => {
      const user = await getUser(userId);
      if (!user) return;
      const product = await productName(state.productType);
      await sendTemplateEmail("extension.confirmed", user.email, {
        name: user.name,
        product,
        date: formatDate(state.createdAt),
        until: formatDate(newEnd),
        weeks: Number(env.EXTENSION_WEEKS) || 2,
        next: formatDate(Math.floor(Date.now() / 1000) + cooldownSec()),
        url: `${env.BETTER_AUTH_URL}/konto#lekcje`,
      });
      await sendTemplateEmail(
        "admin.extension",
        env.CONTACT_EMAIL,
        { name: user.name, email: user.email, product, until: formatDate(newEnd), url: `${env.BETTER_AUTH_URL}/admin/uzytkownicy/${encodeURIComponent(userId)}` },
        undefined,
        user.email,
      );
    })().catch((e) => console.error("[extension] e-mail", e)),
  );
  return true;
}
