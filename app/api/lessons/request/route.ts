import { env, waitUntil } from "cloudflare:workers";
import { getAuth } from "@/lib/auth";
import { sendTemplateEmail } from "@/lib/email";
import { getLessonState } from "@/lib/lessons";

/** Najwyżej jedna prośba o termin na tyle minut (ochrona skrzynki admina przed powtórnym kliknięciem). */
const REQUEST_COOLDOWN_MIN = 10;
const MAX_MESSAGE = 1000;

/** „Umów lekcję”: zapis prośby i e-mail do admina (odpowiedź trafia prosto do kursanta). */
export async function POST(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return Response.redirect(new URL("/logowanie?next=%2Fkonto", request.url), 303);
  const back = (param: string) => Response.redirect(new URL(`/konto?${param}#lekcje`, request.url), 303);

  const userId = session.user.id;
  const { left, free } = await getLessonState(userId);
  if (left <= 0) return back("error=account.request.errNone");
  // Każda lekcja ma już termin albo czekającą prośbę: kolejna prośba tylko by mnożyła maile.
  if (free <= 0) return back("error=account.request.errPending");

  const message = String((await request.formData()).get("message") ?? "").trim().slice(0, MAX_MESSAGE);
  const res = await env.DB.prepare(
    `INSERT INTO lesson_requests (user_id, message)
     SELECT ?, ? WHERE NOT EXISTS (
       SELECT 1 FROM lesson_requests WHERE user_id = ? AND created_at > unixepoch() - ?)`,
  )
    .bind(userId, message || null, userId, REQUEST_COOLDOWN_MIN * 60)
    .run();
  if (res.meta.changes !== 1) return back("error=account.request.errRecent");

  waitUntil(
    sendTemplateEmail(
      "admin.lessonRequest",
      env.CONTACT_EMAIL,
      {
        name: session.user.name,
        email: session.user.email,
        left: free,
        message: message || "—",
        url: `${env.BETTER_AUTH_URL}/admin/uzytkownicy/${userId}#lekcje`,
      },
      undefined,
      session.user.email,
    ).catch((e) => console.error("[lessons] admin e-mail", e)),
  );
  return back("ok=account.request.sent");
}
