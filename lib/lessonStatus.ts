/**
 * Statusy wpisów lesson_requests, które zajmują lekcję z salda: stara prośba o termin (new),
 * rezerwacja sprzed Etapu 11 czekająca na akceptację (pending), umówiona (scheduled) i odwołana przez lektora,
 * czekająca na wybór kursanta (tutor_cancelled: nowy termin albo zwrot). Trzymanie na czas płatności (held)
 * salda nie zajmuje (lekcja jeszcze nieopłacona), ale zajmuje termin w kalendarzu.
 */
export const OPEN_LESSON_STATUSES = ["new", "pending", "scheduled", "tutor_cancelled"] as const;
export const OPEN_LESSON_SQL = `status IN (${OPEN_LESSON_STATUSES.map((s) => `'${s}'`).join(", ")})`;

/** Ile sekund po hold_expires_at trzymanie jeszcze blokuje termin (spóźniony webhook płatności). */
export const HOLD_GRACE_SEC = 600;

/**
 * SQL (alias r): wpis zajmuje termin w kalendarzu. Trzymanie bez daty (płatność asynchroniczna w toku) też.
 */
export const ACTIVE_SLOT_SQL = `(r.status IN ('pending', 'scheduled')
  OR (r.status = 'held' AND (r.hold_expires_at IS NULL OR r.hold_expires_at > unixepoch() - ${HOLD_GRACE_SEC})))`;

/** Anulowanie i zmiana terminu przez kursanta: najpóźniej 12 h przed lekcją (decyzja właściciela 3.12.2026). */
export const CANCEL_NOTICE_SEC = 12 * 3600;
