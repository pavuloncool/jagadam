import { getAuth } from "@/lib/auth";
import { reportTutorAbsent } from "@/lib/bookings";

/** Kursant zgłasza, że lektora nie ma na lekcji (od początku lekcji do rozliczenia): lekcja wraca na ścieżkę „lektor odwołuje”. */
export async function POST(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return Response.redirect(new URL("/logowanie?next=%2Fkonto", request.url), 303);
  const id = Number((await request.formData()).get("id"));
  const ok = Number.isInteger(id) && id > 0 && (await reportTutorAbsent(session.user.id, id));
  const param = ok ? "ok=account.booking.tutorAbsentSent" : "error=account.booking.errTutorAbsent";
  return Response.redirect(new URL(`/konto?${param}#lekcje`, request.url), 303);
}
