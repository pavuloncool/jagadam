"use client";

import { useEffect, useRef } from "react";

/** Numer telefonu: opcjonalny „+” na początku i 6–15 cyfr (tak samo sprawdza `/api/account/level-request`). */
export const PHONE_PATTERN = "\\+?[0-9]{6,15}";

/**
 * Pole telefonu w zgłoszeniu poziomu. Przyjmuje tylko „+” (na początku) i cyfry; błędny numer albo brak numeru
 * przy kontakcie telefonicznym zatrzymuje wysłanie w przeglądarce (komunikat z Sanity), więc strona się
 * nie przeładowuje i wpisana wiadomość zostaje.
 */
export default function PhoneInput({ errorText }: { errorText: string }) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const input = ref.current;
    const form = input?.form;
    if (!input || !form) return;
    const sync = () => {
      const byPhone = (form.elements.namedItem("contact") as RadioNodeList | null)?.value === "phone";
      input.required = byPhone;
      const v = input.value;
      const bad = (byPhone && !v) || (v !== "" && !new RegExp(`^${PHONE_PATTERN}$`).test(v));
      input.setCustomValidity(bad ? errorText : "");
    };
    sync();
    form.addEventListener("change", sync);
    input.addEventListener("input", sync);
    return () => {
      form.removeEventListener("change", sync);
      input.removeEventListener("input", sync);
    };
  }, [errorText]);

  return (
    <input
      ref={ref}
      name="phone"
      type="tel"
      inputMode="tel"
      maxLength={16}
      autoComplete="tel"
      onInput={(e) => {
        const el = e.currentTarget;
        // Tylko cyfry i „+” jako pierwszy znak (wklejone spacje, myślniki i nawiasy znikają).
        const clean = el.value.replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "");
        if (clean !== el.value) el.value = clean;
      }}
    />
  );
}
