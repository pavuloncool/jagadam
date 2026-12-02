import { env } from "cloudflare:workers";
import { getAuth } from "@/lib/auth";
import { isLevel } from "@/lib/level";

/**
 * Kursant deklaruje albo zmienia poziom w „Moje konto”. Zmiana poziomu kasuje potwierdzenie lektora
 * (deklaracja znów jest na odpowiedzialność kursanta); ten sam poziom niczego nie zmienia.
 * Tylko konto z poziomem: brak poziomu ustala lektor (zgłoszenie z „Moje konto”).
 */
export async function POST(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return Response.redirect(new URL("/logowanie?next=%2Fkonto", request.url), 303);
  const back = (param: string) => Response.redirect(new URL(`/konto?${param}#poziom`, request.url), 303);
  const level = (await request.formData()).get("level");
  if (!isLevel(level)) return back("error=account.level.errInvalid");
  // Konto bez poziomu („Zgłoś się do nas”) poziomu sam nie ustawia: robi to lektor po zgłoszeniu.
  await env.DB.prepare(
    `UPDATE users SET level = ?, levelDeclaredAt = ?, levelVerifiedAt = NULL
     WHERE id = ? AND level IS NOT NULL AND level != ?`,
  )
    .bind(level, new Date().toISOString(), session.user.id, level)
    .run();
  return back("ok=account.level.saved");
}
