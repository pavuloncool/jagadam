import { env } from "cloudflare:workers";

/** Sprawy czekające na reakcję admina; panel odpytuje to co minutę, więc zapytanie ma być małe. */
export type AdminPulse = {
  claims: number; // otwarte zgłoszenia i reklamacje kursantów (termin odpowiedzi 14 dni)
  leads: number; // nowe zapytania z formularza
  review: number; // zakupy do weryfikacji
  disputes: number; // otwarte spory
  lastPurchaseId: number; // najnowszy zakup: nowy zakup od otwarcia strony
};

export async function getAdminPulse(): Promise<AdminPulse> {
  const row = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM claims WHERE status = 'open') AS claims,
            (SELECT COUNT(*) FROM leads WHERE status = 'new') AS leads,
            (SELECT COUNT(*) FROM purchases WHERE status = 'needs_review') AS review,
            (SELECT COUNT(*) FROM purchases WHERE dispute_status = 'open') AS disputes,
            (SELECT COALESCE(MAX(id), 0) FROM purchases) AS lastPurchaseId`,
  ).first<AdminPulse>();
  return row ?? { claims: 0, leads: 0, review: 0, disputes: 0, lastPurchaseId: 0 };
}

