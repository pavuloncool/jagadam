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

/** Załącznik e-maila (np. zaproszenie kalendarzowe .ics). `content` jako tekst; kodujemy do base64. */
export type Attachment = { filename: string; content: string; contentType: string };

const base64 = (text: string) => {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
};

export async function sendEmail(msg: { to: string; subject: string; text: string; replyTo?: string; attachments?: Attachment[] }) {
  if (!env.RESEND_API_KEY) {
    // Lokalnie bez klucza: wypisujemy wiadomość do logu zamiast wysyłać.
    console.log(
      `[email:dev] od: ${from()}, do: ${msg.to}${msg.replyTo ? ` (odpowiedź do: ${msg.replyTo})` : ""}\ntemat: ${msg.subject}\n\n${msg.text}` +
        (msg.attachments?.length ? `\n\n[załączniki: ${msg.attachments.map((a) => a.filename).join(", ")}]\n${msg.attachments[0].content}` : ""),
    );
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
      ...(msg.attachments?.length
        ? {
            attachments: msg.attachments.map((a) => ({
              filename: a.filename,
              content: base64(a.content),
              content_type: a.contentType,
            })),
          }
        : {}),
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
  attachments?: Attachment[],
) {
  const tpl = await getEmailTemplate(key, locale);
  await sendEmail({ to, subject: interpolate(tpl.subject, vars), text: interpolate(tpl.body, vars), replyTo, attachments });
}
