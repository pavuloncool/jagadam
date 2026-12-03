import { getAuth } from "@/lib/auth";
import { extendPurchase } from "@/lib/extension";

/** Przedłużenie okna zakupu o 2 tygodnie, raz na 12 tygodni (lib/extension.ts). */
export async function POST(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return Response.redirect(new URL("/logowanie?next=%2Fkonto", request.url), 303);
  const id = Number((await request.formData()).get("purchase"));
  const ok = Number.isInteger(id) && id > 0 && (await extendPurchase(session.user.id, id));
  return Response.redirect(new URL(`/konto?${ok ? "ok=account.extension.done" : "error=account.extension.errState"}#lekcje`, request.url), 303);
}
