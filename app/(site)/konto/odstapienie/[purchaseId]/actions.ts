"use server";

import { redirect } from "next/navigation";
import { refundPurchase } from "@/lib/refunds";
import { getSession } from "@/lib/session";

/**
 * Kursant sam odstępuje od umowy (14 dni, nieodbyte lekcje). Warunki i kwotę sprawdza ponownie
 * `refundPurchase` (właściciel zakupu = zalogowany kursant); podwójne kliknięcie chroni Idempotency-Key.
 */
export async function withdrawAction(purchaseId: number, form: FormData) {
  const session = await getSession();
  if (!session) redirect(`/logowanie?next=${encodeURIComponent(`/konto/odstapienie/${purchaseId}`)}`);
  if (form.get("confirm") !== "on") redirect(`/konto/odstapienie/${purchaseId}?error=account.withdraw.errConfirm`);
  const r = await refundPurchase(session.user.id, purchaseId, { kind: "withdrawal", by: "student" });
  if (r === "done") redirect("/konto?ok=account.withdraw.done");
  redirect(`/konto?error=${r === "stripe" ? "account.withdraw.errStripe" : "account.withdraw.errNone"}`);
}
