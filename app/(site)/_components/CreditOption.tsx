import { formatDate } from "@/lib/format";
import { usableCredits } from "@/lib/referrals";
import type { T } from "@/lib/sanity";
import { formatPLN } from "@/lib/stripe";

/**
 * Checkbox „Użyj kodu” na stronie zakupu (kod za polecenie albo za zwrot lekcji, najwcześniej wygasający).
 * Serwer przy płatności sprawdza kod jeszcze raz (lib/referrals.ts, creditForCheckout).
 */
export default async function CreditOption({ userId, t }: { userId: string; t: T }) {
  const [credit] = await usableCredits(userId);
  if (!credit) return null;
  return (
    <label className="check">
      <input type="checkbox" name="credit" value={credit.key} />
      <span>
        {t("purchase.useCredit", { amount: formatPLN(credit.amount), code: credit.code, date: formatDate(credit.expires_at) })}
      </span>
    </label>
  );
}
