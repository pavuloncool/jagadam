import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";

/** Dla stron panelu: niezalogowany → logowanie, zalogowany bez roli admin → 404 (nie zdradzamy, że panel istnieje). */
export async function requireAdminPage() {
  const session = await getSession();
  if (!session) redirect("/logowanie");
  if ((session.user as { role?: string }).role !== "admin") notFound();
  return session;
}

/** Dla server actions i route handlerów: każda akcja sprawdza rolę sama, layout nie wystarcza. */
export async function assertAdmin() {
  const session = await getSession();
  if (!session || (session.user as { role?: string }).role !== "admin") {
    throw new Error("Forbidden");
  }
  return session;
}

export function isAdmin(user: unknown) {
  return (user as { role?: string } | undefined)?.role === "admin";
}
