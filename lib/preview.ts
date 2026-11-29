import { draftMode } from "next/headers";

/**
 * Czy żądanie jest w trybie podglądu (Presentation Tool w Studio włączył draft mode).
 * Poza renderowaniem strony (cron, webhook) draftMode() rzuca wyjątek, wtedy podglądu nie ma.
 */
export async function isPreview() {
  try {
    return (await draftMode()).isEnabled;
  } catch {
    return false;
  }
}
