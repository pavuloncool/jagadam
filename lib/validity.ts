import { OPEN_LESSON_SQL } from "@/lib/lessonStatus";

/**
 * Okno na lekcje (regulamin, Etap 11): 12 tygodni od zakupu dla każdego produktu z lekcjami. Przy zakupie
 * kursant rezerwuje co najmniej pierwszą lekcję, resztę umawia sam z salda w tym oknie; lekcja zwolniona
 * anulowaniem ≥ 12 h wraca do salda. Okno zakupu można przedłużyć (lib/extension.ts), a odwołanie przez
 * lektora je wstrzymuje (pauseWindow w lib/calendar.ts). Prezent admina: 12 tygodni od otrzymania;
 * oferta indywidualna: okno z oferty (miesiące, ustawia admin). Wybory podcastów (stary mechanizm): 3 miesiące.
 *
 * Lekcje leżą w transzach (`lesson_grants`), suma (qty - expired) = lesson_balance.lessons_total.
 * Lekcje odbyte, umówione i czekające na termin zużywają transze od najwcześniej wygasającej,
 * więc przepada tylko to, czego kursant do daty ważności nie wykorzystał ani nie umówił.
 * Umówienie terminu przed datą ważności chroni lekcję także wtedy, gdy spotkanie wypada później.
 */

/** Domyślne okno oferty indywidualnej (miesiące) i ważność wyborów podcastów. */
export const VALIDITY_MONTHS = 3;
/** Okno na lekcje z zakupu i z prezentu admina (tygodnie od zakupu / otrzymania; decyzja 3.12.2026). */
export const LESSON_WINDOW_WEEKS = 12;
export const GIFT_WINDOW_WEEKS = LESSON_WINDOW_WEEKS;

/** Okno rezerwacji lekcji z zakupu (tygodnie od zakupu): 12 dla każdego produktu. */
export function windowWeeks(_product: string) {
  return LESSON_WINDOW_WEEKS;
}

/** SQL: chwila wygaśnięcia liczona od teraz (months to zawsze liczba całkowita z kodu lub bazy). */
export const expiresSql = (months: number = VALIDITY_MONTHS) => `unixepoch('now', '+${Math.trunc(months)} months')`;
/** SQL: chwila wygaśnięcia za `weeks` tygodni. */
export const expiresWeeksSql = (weeks: number) => `unixepoch('now', '+${Math.trunc(weeks) * 7} days')`;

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

/**
 * Transza z rozliczeniem: `used` odbyte (i przepadłe) z tej transzy, `allocated` odbyte + umówione,
 * `free` do wykorzystania.
 */
export type AllocatedGrant = GrantRow & { used: number; allocated: number; free: number };

/** Transze kursanta z przydziałem zużytych i umówionych lekcji (od najwcześniej wygasającej). */
export async function allocateGrants(db: D1Database, userId: string): Promise<AllocatedGrant[]> {
  const [balance, open, grants] = await db.batch([
    db.prepare("SELECT lessons_used AS n FROM lesson_balance WHERE user_id = ?").bind(userId),
    db.prepare(`SELECT COUNT(*) AS n FROM lesson_requests WHERE user_id = ? AND ${OPEN_LESSON_SQL}`).bind(userId),
    db.prepare("SELECT * FROM lesson_grants WHERE user_id = ? AND qty > expired ORDER BY expires_at, id").bind(userId),
  ]);
  // Najpierw odbyte (od najwcześniej wygasającej transzy), potem umówione i czekające.
  let used = (balance.results[0] as { n: number } | undefined)?.n ?? 0;
  let open_ = (open.results[0] as { n: number } | undefined)?.n ?? 0;
  return (grants.results as GrantRow[]).map((g) => {
    const eff = g.qty - g.expired;
    const u = Math.min(used, eff);
    used -= u;
    const o = Math.min(open_, eff - u);
    open_ -= o;
    return { ...g, used: u, allocated: u + o, free: eff - u - o };
  });
}

/** Lekcje do wykorzystania pogrupowane po dacie ważności (tylko jeszcze ważne). */
export function freeByExpiry(grants: AllocatedGrant[], now = Math.floor(Date.now() / 1000)) {
  const out = new Map<number, number>();
  for (const g of grants) if (g.free > 0 && g.expires_at > now) out.set(g.expires_at, (out.get(g.expires_at) ?? 0) + g.free);
  return [...out].map(([expiresAt, n]) => ({ expiresAt, n }));
}

/**
 * Instrukcje zmniejszające transze o n lekcji (zwrot, korekta admina). Przy zwrocie zakupu najpierw cała
 * jego transza (nieodbyte lekcje tego zakupu, także umówione: rezerwacje ponad saldo anuluje cancelExcessBookings),
 * potem pozostałe od najpóźniej wygasającej: najpierw wolne lekcje, potem cokolwiek (saldo pilnuje osobny warunek).
 */
export function shrinkGrants(db: D1Database, grants: AllocatedGrant[], n: number, purchaseId?: number) {
  const own = grants.filter((g) => purchaseId !== undefined && g.purchase_id === purchaseId);
  const rest = grants.filter((g) => !own.includes(g)).sort((a, b) => b.expires_at - a.expires_at || b.id - a.id);
  const take = new Map<number, number>();
  let left = n;
  const takeFrom = (list: AllocatedGrant[], avail: (g: AllocatedGrant) => number) => {
    for (const g of list) {
      if (left <= 0) break;
      const taken = take.get(g.id) ?? 0;
      const x = Math.min(left, Math.max(0, avail(g) - taken));
      if (x > 0) {
        take.set(g.id, taken + x);
        left -= x;
      }
    }
  };
  // Transza zakupu: bez odbytych (te zostają), reszta w całości.
  takeFrom(own, (g) => g.qty - g.expired - g.used);
  takeFrom(rest, (g) => g.free);
  takeFrom([...own, ...rest], (g) => g.qty - g.expired);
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
