/**
 * Statusy wpisów lesson_requests, które zajmują lekcję z salda (umówione albo czekające).
 * Jedno miejsce dla SQL w lib/validity.ts, lib/purchases.ts i lib/lessons.ts.
 */
export const OPEN_LESSON_STATUSES = ["new", "scheduled"] as const;
export const OPEN_LESSON_SQL = `status IN (${OPEN_LESSON_STATUSES.map((s) => `'${s}'`).join(", ")})`;
