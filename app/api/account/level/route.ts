import { env } from "cloudflare:workers";
import { getAuth } from "@/lib/auth";
import { isLevel } from "@/lib/level";
import { getOpenLevelRequest } from "@/lib/levelRequests";

/**
 * Kursant deklaruje albo zmienia poziom w „Moje konto”. Zmiana poziomu kasuje potwierdzenie lektora
 * (deklaracja znów jest na odpowiedzialność kursanta); ten sam poziom niczego nie zmienia.
 */
export async function POST(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return Response.redirect(new URL("/logowanie?next=%2Fkonto", request.url), 303);
  const back = (param: string) => Response.redirect(new URL(`/konto?${param}#poziom`, request.url), 303);
  const level = (await request.formData()).get("level");
  if (!isLevel(level)) return back("error=account.level.errInvalid");
  // Po zgłoszeniu „ustalmy mój poziom” poziom ustawia wyłącznie lektor.
  if (await getOpenLevelRequest(session.user.id)) return back("error=account.levelRequest.errExists");
  await env.DB.prepare(
    `UPDATE users SET level = ?, levelDeclaredAt = ?, levelVerifiedAt = NULL
     WHERE id = ? AND (level IS NULL OR level != ?)`,
  )
    .bind(level, new Date().toISOString(), session.user.id, level)
    .run();
  return back("ok=account.level.saved");
}
