"use server";

import { redirect } from "next/navigation";
import { refundPurchase } from "@/lib/refunds";
import { getSession } from "@/lib/session";

/**
 * Kursant sam odstępuje od umowy w zakresie wybranych nieodbytych lekcji (14 dni). Wybór, kwotę i warunki
 * sprawdza ponownie `refundPurchase` (właściciel zakupu = zalogowany kursant); podwójne kliknięcie chroni Idempotency-Key.
 */
export async function withdrawAction(purchaseId: number, form: FormData) {
  const session = await getSession();
  if (!session) redirect(`/logowanie?next=${encodeURIComponent(`/konto/odstapienie/${purchaseId}`)}`);
  const bookingIds = form.getAll("l").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const free = Number(form.get("wolne") ?? 0);
  const back = `/konto/odstapienie/${purchaseId}?${new URLSearchParams([
    ...bookingIds.map((id) => ["l", String(id)]),
    ["wolne", String(free)],
    ["krok", "1"],
  ])}`;
  if (form.get("confirm") !== "on") redirect(`${back}&error=account.withdraw.errConfirm`);
  const r = await refundPurchase(session.user.id, purchaseId, {
    kind: "withdrawal",
    by: "student",
    pick: { bookingIds, free: Number.isInteger(free) ? free : -1 },
  });
  if (r === "done") redirect("/konto?ok=account.withdraw.done");
  if (r === "invalid") redirect(`/konto/odstapienie/${purchaseId}?error=account.withdraw.errSelect`);
  redirect(`/konto?error=${r === "stripe" ? "account.withdraw.errStripe" : "account.withdraw.errNone"}`);
}
