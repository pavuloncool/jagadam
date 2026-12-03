import { getAuth } from "@/lib/auth";
import { openClaim } from "@/lib/claims";

/** Reklamacja z „Moje konto” (odpowiedź lektora w 14 dni, lib/claims.ts). */
export async function POST(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return Response.redirect(new URL("/logowanie?next=%2Fkonto", request.url), 303);
  const form = await request.formData();
  const message = String(form.get("message") ?? "").trim();
  const back = (p: string) => Response.redirect(new URL(`/konto?${p}#zwroty`, request.url), 303);
  if (!message) return back("error=account.complaint.errMessage");
  const id = await openClaim({ userId: session.user.id, kind: "complaint", message });
  return back(id ? "ok=account.complaint.sent" : "ok=account.complaint.already");
}
