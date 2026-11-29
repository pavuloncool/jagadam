/** Tylko ścieżki lokalne: chroni przed przekierowaniem na obcą domenę (open redirect). */
export function safeNext(v?: string) {
  return v && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : "/konto";
}
