import { isAdmin } from "@/lib/admin";
import { getAdminPulse } from "@/lib/adminPulse";
import { getAuth } from "@/lib/auth";

/** Puls panelu admina: otwarta karta odpytuje go, żeby pokazać nowe sprawy bez odświeżania strony. */
export async function GET(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session || !isAdmin(session.user)) return Response.json({ error: "forbidden" }, { status: 403 });
  return Response.json(await getAdminPulse(), { headers: { "Cache-Control": "no-store" } });
}
