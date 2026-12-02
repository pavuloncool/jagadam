import { env, waitUntil } from "cloudflare:workers";
import { getAuth } from "@/lib/auth";
import { sendTemplateEmail } from "@/lib/email";
import { CONTACT_PREFS, type ContactPref } from "@/lib/levelRequests";
import { DEFAULT_LOCALE, getCurrentLegal, getT } from "@/lib/sanity";

const text = (v: FormDataEntryValue | null, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/**
 * „Moje konto” → zgłoszenie „ustalmy mój poziom” (konto bez poziomu, wybór „Zgłoś się do nas” przy rejestracji).
 * Jedno otwarte zgłoszenie na konto; zgoda marketingowa tylko dodaje zgodę (nigdy jej nie zdejmuje);
 * e-mail do kontakt@ (odpowiedź trafia do kursanta) i potwierdzenie do kursanta.
 */
export async function POST(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return Response.redirect(new URL("/logowanie?next=%2Fkonto", request.url), 303);
  const back = (param: string) => Response.redirect(new URL(`/konto?${param}#poziom`, request.url), 303);
  const user = session.user;
  const form = await request.formData();

  const message = text(form.get("message"), 2000);
  const phone = text(form.get("phone"), 16);
  const pref = text(form.get("contact"), 10) as ContactPref;
  if (!CONTACT_PREFS.includes(pref)) return back("error=account.levelRequest.errRequired");
  // Ta sama reguła co PHONE_PATTERN w polu formularza (przeglądarka zatrzymuje błędny numer bez przeładowania).
  if ((pref === "phone" || phone) && !/^\+?[0-9]{6,15}$/.test(phone)) return back("error=account.levelRequest.errPhone");

  const privacy = await getCurrentLegal("privacy", { fresh: true });
  if (!privacy) throw new Error("Brak aktualnej polityki prywatności w Sanity");
  if (form.get("privacy") !== privacy.version) return back("error=account.levelRequest.errPrivacy");

  // Tylko konto bez poziomu i bez otwartego zgłoszenia (warunek w SQL: podwójne wysłanie nie dubluje).
  const res = await env.DB.prepare(
    `INSERT INTO leads (kind, email, name, message, phone, contact_pref, privacy_version, user_id)
     SELECT 'level', ?1, ?2, ?3, ?4, ?5, ?6, ?7
     WHERE (SELECT level FROM users WHERE id = ?7) IS NULL
       AND NOT EXISTS (SELECT 1 FROM leads WHERE user_id = ?7 AND kind = 'level' AND status = 'new')`,
  )
    .bind(user.email, user.name, message || null, phone || null, pref, privacy.version, user.id)
    .run();
  if (res.meta.changes !== 1) return back("error=account.levelRequest.errExists");

  if (form.get("marketing") === "on") {
    await env.DB.prepare("UPDATE users SET marketingConsent = 1 WHERE id = ?").bind(user.id).run();
  }

  const t = await getT(DEFAULT_LOCALE, { preview: false });
  const vars = {
    name: user.name,
    email: user.email,
    phone: phone || "—",
    contact: t(`account.levelRequest.contact.${pref}`),
    message: message || "—",
  };
  waitUntil(
    Promise.all([
      sendTemplateEmail("admin.levelRequest", env.CONTACT_EMAIL, { ...vars, url: `${env.BETTER_AUTH_URL}/admin/uzytkownicy/${user.id}#poziom` },
        undefined, user.email),
      sendTemplateEmail("level.requestConfirmation", user.email, vars, undefined, env.CONTACT_EMAIL),
    ]).catch((e) => console.error("[level-request] e-mail", e)),
  );
  return back("ok=account.levelRequest.sent");
}
