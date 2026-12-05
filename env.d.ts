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
    /** Kolejne prywatne adresy iCal (np. kalendarz z innego konta Google); zajętość = suma wszystkich. */
    GOOGLE_CALENDAR_ICS_URL_2?: string;
    GOOGLE_CALENDAR_ICS_URL_3?: string;
    /** Klucz konta serwisowego Google (JSON): zapis lekcji do kalendarza jagadam.online (lib/gcal.ts). */
    GOOGLE_SERVICE_ACCOUNT_KEY?: string;
    /** Identyfikator kalendarza jagadam.online (zapis lekcji); w wrangler.jsonc. */
    GOOGLE_CALENDAR_ID?: string;
  }
}

// Import pliku jako tekstu (Vite `?raw`): nakładka audytu i plik audytu (app/api/audit).
declare module "*?raw" {
  const content: string;
  export default content;
}
