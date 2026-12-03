import { getAuth } from "@/lib/auth";
import { requestGoodwill } from "@/lib/claims";

/** Wniosek o zwrot z dobrej woli (do 28 dni od płatności; decyzja lektora w 14 dni, lib/claims.ts). */
export async function POST(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return Response.redirect(new URL("/logowanie?next=%2Fkonto", request.url), 303);
  const form = await request.formData();
  const id = Number(form.get("purchase"));
  const r = Number.isInteger(id) && id > 0 ? await requestGoodwill(session.user.id, id, String(form.get("message") ?? "")) : "none";
  const param = {
    done: "ok=account.goodwill.sent",
    duplicate: "ok=account.goodwill.sent",
    invalid: "error=account.goodwill.errMessage",
    none: "error=account.goodwill.errState",
  }[r];
  return Response.redirect(new URL(`/konto?${param}#zwroty`, request.url), 303);
}
