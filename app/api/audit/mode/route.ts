import { getAuth } from "@/lib/auth";
import { isAdmin } from "@/lib/admin";
import { AUDIT_COOKIE, AUDIT_TTL_SEC, signAuditCookie } from "@/lib/auditMode";
import { safeNext } from "@/lib/safeNext";

/**
 * Tryb audytu UI (tools/audit-overlay). `?on=1` włącza tylko admin (podpisane ciasteczko na 8 h);
 * potem można przelogować się na konto testowe i oglądać audyt jego oczami. `?off=1` wyłącza (bez logowania).
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const next = safeNext(url.searchParams.get("next") ?? undefined);
  const secure = url.protocol === "https:" ? "; Secure" : "";
  if (url.searchParams.has("off")) {
    return new Response(null, {
      status: 303,
      headers: { Location: next, "Set-Cookie": `${AUDIT_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure}` },
    });
  }
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session || !isAdmin(session.user)) return new Response("Not found", { status: 404 });
  const value = await signAuditCookie();
  return new Response(null, {
    status: 303,
    headers: {
      Location: url.searchParams.has("next") ? next : "/admin",
      "Set-Cookie": `${AUDIT_COOKIE}=${value}; Path=/; Max-Age=${AUDIT_TTL_SEC}; HttpOnly; SameSite=Lax${secure}`,
    },
  });
}
