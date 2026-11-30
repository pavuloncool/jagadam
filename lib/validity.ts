/**
 * Ważność lekcji i wyborów podcastów (regulamin: 3 miesiące od zakupu, nagrody albo prezentu).
 *
 * Lekcje leżą w transzach (`lesson_grants`), suma (qty - expired) = lesson_balance.lessons_total.
 * Lekcje odbyte, umówione i czekające na termin zużywają transze od najwcześniej wygasającej,
 * więc przepada tylko to, czego kursant do daty ważności nie wykorzystał ani nie umówił.
 * Umówienie terminu przed datą ważności chroni lekcję także wtedy, gdy spotkanie wypada później.
 */

export const VALIDITY_MONTHS = 3;

/** SQL: chwila wygaśnięcia liczona od teraz (months to zawsze liczba całkowita z kodu lub bazy). */
export const expiresSql = (months: number = VALIDITY_MONTHS) => `unixepoch('now', '+${Math.trunc(months)} months')`;

export type GrantRow = {
  id: number;
  source: string;
  qty: number;
  expired: number;
  expires_at: number;
  purchase_id: number | null;
  reward_id: number | null;
  created_at: number;
};

/** Transza z rozliczeniem: `allocated` zużyte/umówione z tej transzy, `free` do wykorzystania. */
export type AllocatedGrant = GrantRow & { allocated: number; free: number };

/** Transze kursanta z przydziałem zużytych i umówionych lekcji (od najwcześniej wygasającej). */
export async function allocateGrants(db: D1Database, userId: string): Promise<AllocatedGrant[]> {
  const [balance, open, grants] = await db.batch([
    db.prepare("SELECT lessons_used AS n FROM lesson_balance WHERE user_id = ?").bind(userId),
    db.prepare("SELECT COUNT(*) AS n FROM lesson_requests WHERE user_id = ? AND status IN ('new', 'scheduled')").bind(userId),
    db.prepare("SELECT * FROM lesson_grants WHERE user_id = ? AND qty > expired ORDER BY expires_at, id").bind(userId),
  ]);
  let need = ((balance.results[0] as { n: number } | undefined)?.n ?? 0) + ((open.results[0] as { n: number } | undefined)?.n ?? 0);
  return (grants.results as GrantRow[]).map((g) => {
    const eff = g.qty - g.expired;
    const allocated = Math.min(need, eff);
    need -= allocated;
    return { ...g, allocated, free: eff - allocated };
  });
}

/** Lekcje do wykorzystania pogrupowane po dacie ważności (tylko jeszcze ważne). */
export function freeByExpiry(grants: AllocatedGrant[], now = Math.floor(Date.now() / 1000)) {
  const out = new Map<number, number>();
  for (const g of grants) if (g.free > 0 && g.expires_at > now) out.set(g.expires_at, (out.get(g.expires_at) ?? 0) + g.free);
  return [...out].map(([expiresAt, n]) => ({ expiresAt, n }));
}

/**
 * Instrukcje zmniejszające transze o n lekcji (zwrot, korekta admina). Najpierw transza danego zakupu,
 * potem od najpóźniej wygasającej; najpierw wolne lekcje, potem pozostałe (saldo pilnuje osobny warunek).
 */
export function shrinkGrants(db: D1Database, grants: AllocatedGrant[], n: number, purchaseId?: number) {
  const order = [
    ...grants.filter((g) => purchaseId !== undefined && g.purchase_id === purchaseId),
    ...grants.filter((g) => !(purchaseId !== undefined && g.purchase_id === purchaseId)).sort((a, b) => b.expires_at - a.expires_at || b.id - a.id),
  ];
  const take = new Map<number, number>();
  let left = n;
  // Pierwsze przejście: tylko wolne lekcje; drugie: cokolwiek zostało w transzach.
  for (const pass of ["free", "any"] as const) {
    for (const g of order) {
      if (left <= 0) break;
      const taken = take.get(g.id) ?? 0;
      const avail = (pass === "free" ? g.free : g.qty - g.expired) - taken;
      const x = Math.min(left, Math.max(0, avail));
      if (x > 0) {
        take.set(g.id, taken + x);
        left -= x;
      }
    }
  }
  return [...take].map(([id, x]) =>
    db.prepare("UPDATE lesson_grants SET qty = qty - ? WHERE id = ? AND qty - expired >= ?").bind(x, id, x),
  );
}

/**
 * Cron: lekcje z wygasłych transz, których kursant nie wykorzystał ani nie umówił, przepadają
 * (saldo w dół, wpis „expired” w historii). Wybory podcastów wygasają same (filtr expires_at).
 */
export async function expireLessons(env: Env, now = Math.floor(Date.now() / 1000)) {
  const { results } = await env.DB.prepare(
    "SELECT DISTINCT user_id FROM lesson_grants WHERE expires_at <= ? AND qty > expired",
  )
    .bind(now)
    .all<{ user_id: string }>();
  let lessons = 0;
  for (const { user_id } of results) {
    const grants = await allocateGrants(env.DB, user_id);
    const gone = grants.filter((g) => g.expires_at <= now && g.free > 0);
    const n = gone.reduce((s, g) => s + g.free, 0);
    if (n === 0) continue;
    await env.DB.batch([
      ...gone.map((g) =>
        env.DB.prepare("UPDATE lesson_grants SET expired = expired + ? WHERE id = ? AND qty - expired >= ?").bind(g.free, g.id, g.free),
      ),
      env.DB.prepare(
        "INSERT INTO lesson_ledger (user_id, kind, delta_total) SELECT ?, 'expired', ? FROM lesson_balance WHERE user_id = ? AND lessons_total - ? >= lessons_used",
      ).bind(user_id, -n, user_id, n),
      env.DB.prepare(
        "UPDATE lesson_balance SET lessons_total = lessons_total - ?, updated_at = unixepoch() WHERE user_id = ? AND lessons_total - ? >= lessons_used",
      ).bind(n, user_id, n),
    ]);
    lessons += n;
  }
  return { users: results.length, lessons };
}
