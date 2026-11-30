/** Poziomy CEFR używane w Jagadam. Bez zależności od Workera: importuje to też kod kliencki. */
export const LEVELS = ["A2", "B1", "B2", "C1"] as const;
export type Level = (typeof LEVELS)[number];

export function isLevel(v: unknown): v is Level {
  return typeof v === "string" && (LEVELS as readonly string[]).includes(v);
}
