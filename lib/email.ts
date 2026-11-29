import { env } from "cloudflare:workers";
import { getEmailTemplate, interpolate, type Locale } from "@/lib/sanity";

/** Nadawca z konfiguracji (wrangler.jsonc, EMAIL_FROM); domena musi być zweryfikowana w Resend. */
const from = () => env.EMAIL_FROM || "Jagadam <hello@mail.jagadam.online>";

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Zwykły tekst → prosty HTML: akapity i klikalne linki. */
function textToHtml(text: string) {
  return text
    .split(/\n{2,}/)
    .map((p) => {
      const html = escapeHtml(p)
        .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')
        .replace(/\n/g, "<br>");
      return `<p>${html}</p>`;
    })
    .join("\n");
}

export async function sendEmail(msg: { to: string; subject: string; text: string; replyTo?: string }) {
  if (!env.RESEND_API_KEY) {
    // Lokalnie bez klucza: wypisujemy wiadomość do logu zamiast wysyłać.
    console.log(`[email:dev] od: ${from()}, do: ${msg.to}${msg.replyTo ? ` (odpowiedź do: ${msg.replyTo})` : ""}\ntemat: ${msg.subject}\n\n${msg.text}`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: from(),
      to: [msg.to],
      subject: msg.subject,
      text: msg.text,
      html: textToHtml(msg.text),
      ...(msg.replyTo ? { reply_to: msg.replyTo } : {}),
    }),
  });
  if (!res.ok) {
    // Bez treści wiadomości w logu (zawiera link z tokenem).
    console.error(`[email] Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
    throw new Error(`Resend ${res.status}`);
  }
}

/** Wysyła e-mail z szablonu Sanity (`emailTemplate.key`), podstawiając zmienne {nazwa}. */
export async function sendTemplateEmail(
  key: string,
  to: string,
  vars: Record<string, string | number>,
  locale?: Locale,
  replyTo?: string,
) {
  const tpl = await getEmailTemplate(key, locale);
  await sendEmail({ to, subject: interpolate(tpl.subject, vars), text: interpolate(tpl.body, vars), replyTo });
}
