// Zmienne, których nie ma w .dev.vars ani w wrangler.jsonc, a są ustawiane jako sekrety w Cloudflare.
declare namespace Cloudflare {
  interface Env {
    RESEND_API_KEY?: string;
    SANITY_API_WRITE_TOKEN?: string;
    STRIPE_SECRET_KEY?: string;
    STRIPE_WEBHOOK_SECRET?: string;
    STRIPE_PRICE_PODCAST?: string;
    STRIPE_PRICE_PODCAST_LESSON?: string;
    STRIPE_PRICE_LESSON_PACKAGE?: string;
  }
}
