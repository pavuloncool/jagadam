/**
 * Klucz komunikatu z parametru `?error=` / `?ok=`. Przepuszcza tylko klucze z dozwolonych
 * prefiksów (teksty z Sanity). Inne wartości, np. kody Better Auth po nieudanym potwierdzeniu
 * e-maila (`INVALID_TOKEN`, `TOKEN_EXPIRED`), zamienia na `fallback`; resztę pomija.
 */
export function messageKey(raw: string | undefined, allowedPrefixes: readonly string[], fallback?: string) {
  if (!raw) return undefined;
  if (allowedPrefixes.some((p) => raw.startsWith(p)) && /^[A-Za-z0-9._-]+$/.test(raw)) return raw;
  // Kody Better Auth mają postać WIELKIE_LITERY_Z_PODKRESLENIAMI.
  return /^[A-Z][A-Z0-9_]{2,63}$/.test(raw) ? fallback : undefined;
}

/** Komunikat dla nieudanego linku z e-maila (Better Auth wraca z własnym kodem błędu). */
export const VERIFY_LINK_ERROR = "auth.errVerifyLink";
