import { env, waitUntil } from "cloudflare:workers";
import { sendTemplateEmail } from "@/lib/email";
import { formatDate } from "@/lib/format";
import { formatPLN, getOrCreateCustomer, stripe } from "@/lib/stripe";

/**
 * Polecenia (CLAUDE.md, rozdz. 7): „Poleć znajomego. Gdy wyda u nas 300 zł, dostajesz 100 zł na kolejne zakupy.”
 * - Każde konto ma kod polecający (np. JULIA100); link to `<origin>/?kod=JULIA100`.
 * - Wejście z linku zapisuje kod w cookie na 30 dni; rejestracja przypina go do konta (referredAt).
 * - Po 30 dniach od referredAt cron sumuje, ile polecony faktycznie zapłacił w tym oknie (po zwrotach).
 *   ≥ REFERRAL_SPEND_THRESHOLD → ambasador dostaje kod promocyjny Stripe na REFERRAL_CREDIT
 *   (jednorazowy, tylko dla jego klienta Stripe, ważny 3 miesiące). Do tej pory mija termin odstąpienia
 *   i rozliczają się zwroty, więc kodu nie trzeba cofać.
 * - Admin może wstrzymać wydanie kodu (status held) przy podejrzeniu polecenia samego siebie.
 */

export const REFERRAL_COOKIE = "jagadam_ref";
export const REFERRAL_COOKIE_DAYS = 30;
/** Okno od rejestracji poleconej osoby, w którym liczą się jej wydatki. */
export const REFERRAL_WINDOW_DAYS = 30;
/** Ważność kodu (miesiące). */
export const CREDIT_VALID_MONTHS = 3;
/** Jak długo trzymamy IP z rejestracji (tylko do sprawdzania polecenia samego siebie). */
export const SIGNUP_IP_DAYS = 60;

const grosze = (name: "REFERRAL_SPEND_THRESHOLD" | "REFERRAL_CREDIT") => {
  const n = Number(env[name]);
  if (!Number.isInteger(n) || n <= 0) throw new Error(`Brak ${name} w konfiguracji`);
  return n;
};
export const spendThreshold = () => grosze("REFERRAL_SPEND_THRESHOLD");
export const creditAmount = () => grosze("REFERRAL_CREDIT");

/**
 * SQL: suma zapłacona przez poleconego `?` w 30 dniach od referredAt (grosze, po zwrotach częściowych;
 * zakupy w pełni zwrócone mają status refunded i się nie liczą). Wszystkie produkty, także oferty indywidualne.
 */
export const REFEREE_SPENT_SQL = `(SELECT COALESCE(SUM(p.amount_pln - p.refunded_amount), 0) FROM purchases p
  JOIN users r ON r.id = p.user_id
  WHERE p.user_id = ? AND p.status = 'paid'
    AND p.created_at >= unixepoch(r.referredAt) AND p.created_at < unixepoch(r.referredAt) + ${REFERRAL_WINDOW_DAYS * 86400})`;

// Bez znaków mylących się na oko (0/O, 1/I/L).
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

function randomChars(n: number) {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/** „Julia Nowak” → „JULIA”; same litery A–Z, najwyżej 10 znaków. */
function namePart(name: string) {
  const word = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[łŁ]/g, "L")
    .toUpperCase()
    .split(/[^A-Z]+/)
    .find((w) => w.length > 0);
  return (word ?? "JAGADAM").slice(0, 10);
}

export function normalizeCode(v: string | null | undefined) {
  const s = (v ?? "").trim().toUpperCase();
  return /^[A-Z0-9-]{3,40}$/.test(s) ? s : null;
}

/** Kod polecający konta; nadawany przy pierwszej potrzebie (rejestracja lub zakładka „Poleć”). */
export async function ensureReferralCode(userId: string): Promise<string> {
  const user = await env.DB.prepare("SELECT name, referralCode FROM users WHERE id = ?")
    .bind(userId)
    .first<{ name: string; referralCode: string | null }>();
  if (!user) throw new Error("Brak konta");
  if (user.referralCode) return user.referralCode;
  const base = namePart(user.name);
  for (let i = 0; i < 20; i++) {
    // Najpierw krótkie, czytelne kody (JULIA100–JULIA999), potem dłuższe.
    const suffix = i < 10 ? String(100 + Math.floor(Math.random() * 900)) : randomChars(4);
    const code = `${base}${suffix}`;
    try {
      const res = await env.DB.prepare("UPDATE users SET referralCode = ? WHERE id = ? AND referralCode IS NULL")
        .bind(code, userId)
        .run();
      if (res.meta.changes === 1) return code;
      break; // ktoś nadał kod równolegle
    } catch (e) {
      if (!String(e).includes("UNIQUE")) throw e;
    }
  }
  const again = await env.DB.prepare("SELECT referralCode FROM users WHERE id = ?")
    .bind(userId)
    .first<{ referralCode: string | null }>();
  if (!again?.referralCode) throw new Error("Nie udało się nadać kodu polecającego");
  return again.referralCode;
}

/** Ambasador po kodzie z cookie (do przypięcia przy rejestracji). */
export async function findAmbassadorByCode(code: string | null) {
  if (!code) return null;
  const row = await env.DB.prepare("SELECT id FROM users WHERE referralCode = ?").bind(code).first<{ id: string }>();
  return row?.id ?? null;
}

export function readCookie(header: string | null | undefined, name: string) {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

/** Kod nagrody, np. JULIA-7K2Q (część imienia z kodu polecającego ambasadora). */
export function creditCode(ambassadorReferralCode: string | null) {
  const part = ambassadorReferralCode?.match(/^[A-Z]+/)?.[0] ?? "JAGADAM";
  return `${part}-${randomChars(4)}`;
}

// --- Wydawanie kodów (cron) ----------------------------------------------------------

type Due = { referee_id: string; ambassador_id: string; amb_code: string | null; spent: number };

/**
 * Codziennie: polecone osoby, którym minęło 30 dni od referredAt, a nie mają decyzji (albo kod utknął
 * w „issuing”). Mniej niż próg → „none”. Próg → kod w Stripe i e-mail do ambasadora.
 * Wstrzymane przez admina (held) czekają na jego decyzję.
 */
export async function issueReferralCredits(now = Math.floor(Date.now() / 1000)) {
  const { results } = await env.DB.prepare(
    `SELECT u.id AS referee_id, u.referredByUserId AS ambassador_id, a.referralCode AS amb_code,
            ${REFEREE_SPENT_SQL.replace("p.user_id = ?", "p.user_id = u.id")} AS spent
     FROM users u JOIN users a ON a.id = u.referredByUserId
     LEFT JOIN referral_credits c ON c.referee_id = u.id
     WHERE u.referredAt IS NOT NULL AND unixepoch(u.referredAt) + ? <= ?
       AND (c.id IS NULL OR c.status = 'issuing')
     LIMIT 50`,
  )
    .bind(REFERRAL_WINDOW_DAYS * 86400, now)
    .all<Due>();
  const threshold = spendThreshold();
  let issued = 0;
  let none = 0;
  for (const r of results) {
    if (r.spent < threshold) {
      await env.DB.prepare(
        `INSERT INTO referral_credits (ambassador_id, referee_id, status, spent, decided_at)
         VALUES (?, ?, 'none', ?, unixepoch()) ON CONFLICT(referee_id) DO NOTHING`,
      )
        .bind(r.ambassador_id, r.referee_id, r.spent)
        .run();
      none++;
      continue;
    }
    try {
      if (await issueCredit(r)) issued++;
    } catch (e) {
      console.error("[referral] kod nie wydany", r.referee_id, e);
    }
  }
  return { checked: results.length, issued, none };
}

/** Rezerwacja wiersza („issuing”), kupon i kod w Stripe (Idempotency-Key = id wiersza), potem „issued” i e-mail. */
async function issueCredit(r: Due) {
  await env.DB.prepare(
    `INSERT INTO referral_credits (ambassador_id, referee_id, status, spent, amount, code)
     VALUES (?, ?, 'issuing', ?, ?, ?) ON CONFLICT(referee_id) DO NOTHING`,
  )
    .bind(r.ambassador_id, r.referee_id, r.spent, creditAmount(), creditCode(r.amb_code))
    .run();
  const row = await env.DB.prepare(
    "SELECT id, code, amount, status FROM referral_credits WHERE referee_id = ?",
  )
    .bind(r.referee_id)
    .first<{ id: number; code: string; amount: number; status: string }>();
  if (!row || row.status !== "issuing") return false;

  const amb = await env.DB.prepare("SELECT id, name, email FROM users WHERE id = ?")
    .bind(r.ambassador_id)
    .first<{ id: string; name: string; email: string }>();
  if (!amb) return false;
  const customer = await getOrCreateCustomer(amb);
  const expiresAt = Math.floor(addMonths(new Date(), CREDIT_VALID_MONTHS).getTime() / 1000);
  const coupon = await stripe<{ id: string }>(
    "POST",
    "/coupons",
    {
      amount_off: row.amount,
      currency: "pln",
      duration: "once",
      max_redemptions: 1,
      name: `Polecenie ${row.code}`,
      metadata: { app: "jagadam", referral_credit_id: String(row.id) },
    },
    `referral-coupon-${row.id}`,
  );
  const promo = await stripe<{ id: string; expires_at: number }>(
    "POST",
    "/promotion_codes",
    {
      // API Stripe od 2025-09 (clover): kupon w `promotion`, nie w `coupon`.
      promotion: { type: "coupon", coupon: coupon.id },
      code: row.code,
      customer,
      max_redemptions: 1,
      expires_at: expiresAt,
      metadata: { app: "jagadam", referral_credit_id: String(row.id) },
    },
    `referral-promo-${row.id}`,
  );
  const upd = await env.DB.prepare(
    `UPDATE referral_credits SET status = 'issued', stripe_coupon_id = ?, stripe_promotion_code_id = ?, expires_at = ?,
       decided_at = unixepoch() WHERE id = ? AND status = 'issuing'`,
  )
    .bind(coupon.id, promo.id, promo.expires_at ?? expiresAt, row.id)
    .run();
  if (upd.meta.changes === 1) {
    waitUntil(sendCreditEmail(row.id).catch((e) => console.error("[referral] e-mail", e)));
  }
  return upd.meta.changes === 1;
}

function addMonths(d: Date, months: number) {
  const x = new Date(d);
  x.setMonth(x.getMonth() + months);
  return x;
}

async function sendCreditEmail(creditId: number) {
  const row = await env.DB.prepare(
    `SELECT c.code, c.amount, c.expires_at, a.name, a.email, u.name AS referee
     FROM referral_credits c JOIN users a ON a.id = c.ambassador_id JOIN users u ON u.id = c.referee_id
     WHERE c.id = ?`,
  )
    .bind(creditId)
    .first<{ code: string; amount: number; expires_at: number; name: string; email: string; referee: string }>();
  if (!row) return;
  await sendTemplateEmail("referral.credit", row.email, {
    name: row.name,
    referee: row.referee,
    code: row.code,
    amount: formatPLN(row.amount),
    expires: formatDate(row.expires_at),
    url: `${env.BETTER_AUTH_URL}/konto/polec`,
  });
}

// --- Użycie kodu przy zakupie ------------------------------------------------------------

export type UsableCredit = {
  /** Wartość pola `credit` w formularzu: liczba = kod za polecenie, „z<id>” = kod za zwrot (lib/tutorRefund.ts). */
  key: string;
  kind: "referral" | "refund";
  id: number;
  code: string;
  amount: number;
  expires_at: number;
  promotionCodeId: string;
};

/** Ważne, niewykorzystane kody kursanta: za polecenie i za zwrot lekcji (najpierw najwcześniej wygasające). */
export async function usableCredits(userId: string): Promise<UsableCredit[]> {
  const { results } = await env.DB.prepare(
    `SELECT 'referral' AS kind, id, code, amount, expires_at, stripe_promotion_code_id AS promotionCodeId FROM referral_credits
     WHERE ambassador_id = ?1 AND status = 'issued' AND redeemed_at IS NULL AND expires_at > unixepoch()
     UNION ALL
     SELECT 'refund' AS kind, id, code, amount, expires_at, stripe_promotion_code_id AS promotionCodeId FROM refund_credits
     WHERE user_id = ?1 AND status = 'issued' AND redeemed_at IS NULL AND expires_at > unixepoch()
     ORDER BY expires_at`,
  )
    .bind(userId)
    .all<Omit<UsableCredit, "key">>();
  return results.map((c) => ({ ...c, key: c.kind === "refund" ? `z${c.id}` : String(c.id) }));
}

/**
 * Kod wybrany na stronie zakupu (pole `credit`). Serwer sprawdza, że kod należy do kursanta,
 * jest wydany, ważny i niewykorzystany. Zwraca parametry sesji Checkout (discounts + metadane) albo nic.
 */
export async function creditForCheckout(userId: string, raw: FormDataEntryValue | null) {
  if (typeof raw !== "string" || !raw) return null;
  const credit = (await usableCredits(userId)).find((c) => c.key === raw);
  if (!credit) return null;
  return {
    discounts: [{ promotion_code: credit.promotionCodeId }],
    metadata: credit.kind === "refund" ? { refund_credit_id: String(credit.id) } : { referral_credit_id: String(credit.id) },
  };
}

/** Zapis wykorzystania kodu (w batchu realizacji zakupu). Kod jednorazowy pilnuje też Stripe (max_redemptions). */
export function redeemCreditStmt(creditId: number, userId: string, purchaseIdSql: string, sessionId: string) {
  return env.DB.prepare(
    `UPDATE referral_credits SET redeemed_at = unixepoch(), redeemed_purchase_id = ${purchaseIdSql}
     WHERE id = ? AND ambassador_id = ? AND redeemed_at IS NULL`,
  ).bind(sessionId, creditId, userId);
}

/** Jak redeemCreditStmt, dla kodu za zwrot lekcji. */
export function redeemRefundCreditStmt(creditId: number, userId: string, purchaseIdSql: string, sessionId: string) {
  return env.DB.prepare(
    `UPDATE refund_credits SET redeemed_at = unixepoch(), redeemed_purchase_id = ${purchaseIdSql}
     WHERE id = ? AND user_id = ? AND redeemed_at IS NULL`,
  ).bind(sessionId, creditId, userId);
}

// --- Panel admina -------------------------------------------------------------------------

/** Wstrzymanie wydania kodu (przed decyzją). Zwolnienie usuwa wstrzymanie: cron zdecyduje przy następnym przebiegu. */
export async function holdCredit(refereeId: string) {
  await env.DB.prepare(
    `INSERT INTO referral_credits (ambassador_id, referee_id, status)
     SELECT referredByUserId, id, 'held' FROM users WHERE id = ? AND referredByUserId IS NOT NULL
     ON CONFLICT(referee_id) DO NOTHING`,
  )
    .bind(refereeId)
    .run();
}

export async function releaseCredit(refereeId: string) {
  await env.DB.prepare("DELETE FROM referral_credits WHERE referee_id = ? AND status = 'held'").bind(refereeId).run();
}

export type CreditStatus = "waiting" | "held" | "issuing" | "active" | "redeemed" | "expired" | "none";

export function creditStatus(
  c: { status: string | null; redeemed_at: number | null; expires_at: number | null },
  now = Date.now() / 1000,
): CreditStatus {
  if (!c.status) return "waiting";
  if (c.status === "issued") {
    if (c.redeemed_at) return "redeemed";
    return (c.expires_at ?? 0) > now ? "active" : "expired";
  }
  return c.status as CreditStatus;
}

/** Retencja: IP z rejestracji kasujemy po 60 dniach. */
export async function purgeSignupIps() {
  const res = await env.DB.prepare(
    `UPDATE users SET signupIp = NULL, signupIpAt = NULL
     WHERE signupIp IS NOT NULL AND unixepoch(signupIpAt) < unixepoch() - ?`,
  )
    .bind(SIGNUP_IP_DAYS * 86400)
    .run();
  return res.meta.changes;
}
