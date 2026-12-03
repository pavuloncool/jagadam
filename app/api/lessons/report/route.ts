import { getAuth } from "@/lib/auth";
import { reportLesson } from "@/lib/claims";

/** „Lekcja się nie odbyła”: zgłoszenie w 72 h od rozliczenia (lib/claims.ts). */
export async function POST(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  const form = await request.formData();
  const id = Number(form.get("id"));
  if (!session) return Response.redirect(new URL(`/logowanie?next=${encodeURIComponent(`/konto/zgloszenie/${id}`)}`, request.url), 303);
  const r = Number.isInteger(id) && id > 0 ? await reportLesson(session.user.id, id, String(form.get("message") ?? "")) : "none";
  const param = {
    done: "ok=account.report.sent",
    duplicate: "ok=account.report.already",
    late: "error=account.report.errLate",
    none: "error=account.report.errState",
  }[r];
  return Response.redirect(new URL(`/konto?${param}#lekcje`, request.url), 303);
}
