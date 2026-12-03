import { getAuth } from "@/lib/auth";
import { refundTutorCancelled } from "@/lib/tutorRefund";

/** Lekcja odwołana przez lektora: kursant wybiera zwrot za tę lekcję zamiast nowego terminu (lib/tutorRefund.ts). */
export async function POST(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return Response.redirect(new URL("/logowanie?next=%2Fkonto", request.url), 303);
  const form = await request.formData();
  const id = Number(form.get("id"));
  if (form.get("confirm") !== "on") return Response.redirect(new URL("/konto?error=account.tutorCancel.errConfirm#lekcje", request.url), 303);
  const r = Number.isInteger(id) && id > 0 ? await refundTutorCancelled(session.user.id, id) : "none";
  const param = {
    done: "ok=account.tutorCancel.refunded",
    claim: "ok=account.tutorCancel.claimed",
    stripe: "error=account.tutorCancel.errStripe",
    none: "error=account.tutorCancel.errState",
  }[r];
  return Response.redirect(new URL(`/konto?${param}#lekcje`, request.url), 303);
}
