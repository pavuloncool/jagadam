/**
 * Statusy wpisów lesson_requests, które zajmują lekcję z salda: stara prośba o termin (new),
 * rezerwacja czekająca na akceptację (pending) i umówiona (scheduled). Trzymanie na czas płatności (held)
 * salda nie zajmuje (lekcja jeszcze nieopłacona), ale zajmuje termin w kalendarzu.
 */
export const OPEN_LESSON_STATUSES = ["new", "pending", "scheduled"] as const;
export const OPEN_LESSON_SQL = `status IN (${OPEN_LESSON_STATUSES.map((s) => `'${s}'`).join(", ")})`;

/** Ile sekund po hold_expires_at trzymanie jeszcze blokuje termin (spóźniony webhook płatności). */
export const HOLD_GRACE_SEC = 600;

/**
 * SQL (alias r): wpis zajmuje termin w kalendarzu. Trzymanie bez daty (płatność asynchroniczna w toku) też.
 */
export const ACTIVE_SLOT_SQL = `(r.status IN ('pending', 'scheduled')
  OR (r.status = 'held' AND (r.hold_expires_at IS NULL OR r.hold_expires_at > unixepoch() - ${HOLD_GRACE_SEC})))`;
