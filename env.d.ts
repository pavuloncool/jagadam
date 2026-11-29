// Zmienne, których nie ma w .dev.vars ani w wrangler.jsonc, a są ustawiane jako sekrety w Cloudflare.
declare namespace Cloudflare {
  interface Env {
    BETTER_AUTH_URL?: string;
    RESEND_API_KEY?: string;
  }
}
