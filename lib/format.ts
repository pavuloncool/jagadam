/** Data z sekund Unix, np. „29 grudnia 2026”. */
export function formatDate(unixSec: number) {
  return new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Warsaw" }).format(
    new Date(unixSec * 1000),
  );
}

/** Data i godzina z sekund Unix w czasie Warszawy, np. „3 grudnia 2026, 18:00”. */
export function formatDateTime(unixSec: number) {
  return new Intl.DateTimeFormat("pl-PL", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Warsaw",
  }).format(new Date(unixSec * 1000));
}
