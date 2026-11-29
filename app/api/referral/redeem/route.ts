import { getAuth } from "@/lib/auth";
import { redeemReward } from "@/lib/referrals";

/** Realizacja kodu nagrody przez ambasadora (formularz w zakładce „Poleć”). */
export async function POST(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return Response.redirect(new URL("/logowanie?next=%2Fkonto%2Fpolec", request.url), 303);
  const code = String((await request.formData()).get("code") ?? "");
  const result = await redeemReward(session.user.id, code);
  const param = result === "done" ? "ok=refer.redeemDone" : `error=refer.err.${result}`;
  return Response.redirect(new URL(`/konto/polec?${param}`, request.url), 303);
}
