/** Data z sekund Unix, np. „29 grudnia 2026”. */
export function formatDate(unixSec: number) {
  return new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Warsaw" }).format(
    new Date(unixSec * 1000),
  );
}
