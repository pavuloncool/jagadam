import { getAuth } from "@/lib/auth";
import { cancelByStudent } from "@/lib/bookings";

/** Anulowanie lekcji przez kursanta: ≥ 12 h przed → wraca do salda, < 12 h → przepada (lib/bookings.ts). */
export async function POST(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return Response.redirect(new URL("/logowanie?next=%2Fkonto", request.url), 303);
  const id = Number((await request.formData()).get("id"));
  const r = Number.isInteger(id) && id > 0 ? await cancelByStudent(session.user.id, id) : "none";
  const param = r === "none" ? "error=account.booking.errCancel" : `ok=account.booking.${r}`;
  return Response.redirect(new URL(`/konto?${param}#lekcje`, request.url), 303);
}
