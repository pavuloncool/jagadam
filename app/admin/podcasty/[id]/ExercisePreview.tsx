import { GAP_MARKER, type Exercise } from "@/lib/exercises";
import type { T } from "@/lib/sanity";

/** Podgląd ćwiczenia tak, jak zobaczy je uczeń (pola nieaktywne), plus odpowiedź i wyjaśnienie dla admina. */
export default function ExercisePreview({ exercise: ex, t }: { exercise: Exercise; t: T }) {
  return (
    <div className="preview">
      {ex.type === "gap" && (
        <p>
          {ex.prompt.split(GAP_MARKER).map((part, i, arr) => (
            <span key={i}>
              {part}
              {i < arr.length - 1 && <input disabled size={12} aria-label={t("admin.ex.preview")} />}
            </span>
          ))}
        </p>
      )}
      {ex.type === "choice" && (
        <fieldset disabled>
          <legend>{ex.prompt}</legend>
          {ex.options.map((o) => (
            <label key={o} className="check">
              <input type="radio" name={`p${ex.id}`} /> {o}
            </label>
          ))}
        </fieldset>
      )}
      {ex.type === "open" && (
        <>
          <p>{ex.prompt}</p>
          <textarea disabled rows={2} />
        </>
      )}
      <p className="muted">
        {t("admin.ex.answer")}: <strong>{ex.answer}</strong>
        {ex.explanation && (
          <>
            <br />
            {t("admin.ex.explanation")}: {ex.explanation}
          </>
        )}
      </p>
    </div>
  );
}
