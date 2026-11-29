import { env, waitUntil } from "cloudflare:workers";
import { getAuth } from "@/lib/auth";
import { sendTemplateEmail } from "@/lib/email";
import { LEAD_DAILY_LIMIT, LEAD_LEVELS, LEAD_MAX_COUNT } from "@/lib/offers";
import { DEFAULT_LOCALE, getCurrentLegal, getT } from "@/lib/sanity";
import { verifyTurnstile } from "@/lib/turnstile";

type Body = {
  name?: unknown;
  email?: unknown;
  goal?: unknown;
  industry?: unknown;
  level?: unknown;
  podcasts?: unknown;
  lessons?: unknown;
  message?: unknown;
  privacy?: unknown;
  token?: unknown;
};

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const count = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= LEAD_MAX_COUNT ? n : null;
};
const fail = (error: string, status = 400) => Response.json({ error }, { status });

/**
 * Formularz „Podcasty i lekcje specjalnie dla Ciebie” → leads + e-mail do kontakt@ (reply-to = prospekt)
 * + potwierdzenie do prospekta. Bez konta; Turnstile jak przy rejestracji.
 */
export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return fail("error.generic");
  }

  const name = text(body.name, 100);
  const email = text(body.email, 200).toLowerCase();
  const goal = text(body.goal, 1000);
  const industry = text(body.industry, 200);
  const level = text(body.level, 20);
  const message = text(body.message, 2000);
  const podcasts = count(body.podcasts);
  const lessons = count(body.lessons);

  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("lead.errRequired");
  if (!goal) return fail("lead.errRequired");
  if (!(LEAD_LEVELS as readonly string[]).includes(level)) return fail("lead.errRequired");
  if (podcasts === null || lessons === null || podcasts + lessons === 0) return fail("lead.errCounts");

  const privacy = await getCurrentLegal("privacy", { fresh: true });
  if (!privacy) throw new Error("Brak aktualnej polityki prywatności w Sanity");
  if (body.privacy !== privacy.version) return fail("lead.errPrivacy");

  if (!(await verifyTurnstile(typeof body.token === "string" ? body.token : null, request.headers.get("cf-connecting-ip")))) {
    return fail("error.turnstile");
  }

  const session = await getAuth().api.getSession({ headers: request.headers });
  const res = await env.DB.prepare(
    `INSERT INTO leads (email, name, goal, industry, level, podcasts_count, lessons_count, message, privacy_version, user_id)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10
     WHERE (SELECT COUNT(*) FROM leads WHERE email = ?1 AND created_at > unixepoch() - 86400) < ?11`,
  )
    .bind(email, name, goal, industry || null, level, podcasts, lessons, message || null, privacy.version,
      session?.user.id ?? null, LEAD_DAILY_LIMIT)
    .run();
  if (res.meta.changes !== 1) return fail("lead.errTooMany", 429);
  const leadId = res.meta.last_row_id;

  const t = await getT(DEFAULT_LOCALE, { preview: false });
  const vars = {
    name,
    email,
    goal,
    industry: industry || "—",
    level: t(`lead.level.${level}`),
    podcasts,
    lessons,
    message: message || "—",
  };
  waitUntil(
    Promise.all([
      sendTemplateEmail("admin.newLead", env.CONTACT_EMAIL, { ...vars, url: `${env.BETTER_AUTH_URL}/admin/zapytania/${leadId}` },
        undefined, email),
      sendTemplateEmail("lead.confirmation", email, vars, undefined, env.CONTACT_EMAIL),
    ]).catch((e) => console.error("[lead] e-mail", e)),
  );
  return Response.json({ ok: true });
}
