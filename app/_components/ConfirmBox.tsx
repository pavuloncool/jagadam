import Link from "next/link";

/**
 * Ostrzeżenie przed nieodwracalną zmianą (anulowanie, zmiana terminu, nieobecność, odrzucenie).
 * Bez JS: przycisk „Anuluj” / „Zmień” prowadzi na tę samą stronę z parametrem, a dopiero tutaj
 * „Potwierdź” wysyła formularz; „Porzuć” wraca bez zmian. `children` = ukryte pola formularza.
 */
export default function ConfirmBox({
  message,
  confirmLabel,
  cancelLabel,
  cancelHref,
  action,
  children,
}: {
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  cancelHref: string;
  /** Adres (POST) albo server action. */
  action: string | ((form: FormData) => void | Promise<void>);
  children?: React.ReactNode;
}) {
  return (
    <div className="confirm" role="alertdialog" aria-live="assertive">
      <p>{message}</p>
      <div className="row">
        {typeof action === "string" ? (
          <form method="post" action={action}>
            {children}
            <button type="submit">{confirmLabel}</button>
          </form>
        ) : (
          <form action={action}>
            {children}
            <button type="submit">{confirmLabel}</button>
          </form>
        )}
        <Link className="button" href={cancelHref}>
          {cancelLabel}
        </Link>
      </div>
    </div>
  );
}
