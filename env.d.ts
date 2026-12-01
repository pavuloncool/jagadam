// Zmienne, których nie ma w .dev.vars ani w wrangler.jsonc, a są ustawiane jako sekrety w Cloudflare.
declare namespace Cloudflare {
  interface Env {
    RESEND_API_KEY?: string;
    SANITY_API_WRITE_TOKEN?: string;
    /** Token z rolą Viewer: podgląd szkiców w Presentation Tool (tylko po stronie serwera). */
    SANITY_API_READ_TOKEN?: string;
    STRIPE_SECRET_KEY?: string;
    STRIPE_WEBHOOK_SECRET?: string;
    /** Prywatny adres iCal kalendarza Google właściciela (tylko odczyt zajętości; lib/calendar.ts). */
    GOOGLE_CALENDAR_ICS_URL?: string;
  }
}
