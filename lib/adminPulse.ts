import { env } from "cloudflare:workers";

/** Sprawy czekające na reakcję admina; panel odpytuje to co minutę, więc zapytanie ma być małe. */
export type AdminPulse = {
  bookings: number; // rezerwacje do akceptacji i prośby o zmianę terminu
  leads: number; // nowe zapytania z formularza
  review: number; // zakupy do weryfikacji
  disputes: number; // otwarte spory
  lastPurchaseId: number; // najnowszy zakup: nowy zakup od otwarcia strony
};

export async function getAdminPulse(): Promise<AdminPulse> {
  const row = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM lesson_requests WHERE status = 'pending'
               OR (status = 'scheduled' AND reschedule_ts IS NOT NULL)) AS bookings,
            (SELECT COUNT(*) FROM leads WHERE status = 'new') AS leads,
            (SELECT COUNT(*) FROM purchases WHERE status = 'needs_review') AS review,
            (SELECT COUNT(*) FROM purchases WHERE dispute_status = 'open') AS disputes,
            (SELECT COALESCE(MAX(id), 0) FROM purchases) AS lastPurchaseId`,
  ).first<AdminPulse>();
  return row ?? { bookings: 0, leads: 0, review: 0, disputes: 0, lastPurchaseId: 0 };
}

