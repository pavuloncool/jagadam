/**
 * Retencja (CLAUDE.md rozdz. 4): konto bez logowania przez 12 miesięcy jest usuwane.
 * Kaskady FK usuwają sesje, zakupy, dostępy, saldo, historię, prośby o lekcje i nagrody;
 * `leads.user_id`, `offers.user_id` i `users.referredByUserId` przechodzą na NULL (leady zostają).
 * Admina nigdy nie usuwamy. Dane płatności zostają w Stripe.
 */

export const INACTIVE_MONTHS = 12;

export async function deleteInactiveAccounts(env: Env, now = new Date()) {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - INACTIVE_MONTHS);
  const res = await env.DB.prepare(
    `DELETE FROM users
     WHERE role != 'admin'
       AND COALESCE(lastLoginAt, createdAt) < ?`,
  )
    .bind(cutoff.toISOString())
    .run();
  return { cutoff: cutoff.toISOString(), deleted: res.meta.changes ?? 0 };
}
