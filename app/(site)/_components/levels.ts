import { LEVELS } from "@/lib/levelList";

/** Klucze nazw poziomów (Sanity, „Elementy wspólne” → „Poziomy”): level.A2 … level.C1. */
export const LEVEL_KEYS = LEVELS.map((l) => `level.${l}` as const);
export type LevelKey = (typeof LEVEL_KEYS)[number];
