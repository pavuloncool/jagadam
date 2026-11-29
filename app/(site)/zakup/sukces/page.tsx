import { env } from "cloudflare:workers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getT } from "@/lib/sanity";
import { getSession } from "@/lib/session";

/**
 * Strona po powrocie ze Stripe. Tylko POKAZUJE stan zakupu zapisany przez webhook;
 * niczego nie nadaje, więc ponowne wejście nic nie zmienia.
 */
export default async function SuccessPage({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/logowanie");
  const { session_id } = await searchParams;
  const [t, purchase] = await Promise.all([
    getT(),
    session_id
      ? env.DB.prepare("SELECT status FROM purchases WHERE stripe_session_id = ? AND user_id = ?")
          .bind(session_id, session.user.id)
          .first<{ status: string }>()
      : Promise.resolve(null),
  ]);

  return (
    <main>
      <h1>{t("purchase.success.title")}</h1>
      {purchase?.status === "paid" ? (
        <>
          <p className="notice">{t("purchase.success.done")}</p>
          <p>
            <Link href="/konto">{t("purchase.success.goAccount")}</Link>
          </p>
        </>
      ) : (
        <>
          {/* Webhook zwykle dociera w kilka sekund; BLIK/P24 mogą potrzebować dłużej. */}
          <meta httpEquiv="refresh" content="5" />
          <p>{t("purchase.success.pending")}</p>
        </>
      )}
    </main>
  );
}
