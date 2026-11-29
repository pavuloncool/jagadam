import { EXERCISE_TYPES, type Exercise } from "@/lib/exercises";
import type { T } from "@/lib/sanity";

/** Formularz ćwiczenia (dodawanie i edycja). Bez JS: zwykły formularz z server action. */
export default function ExerciseForm({
  t,
  action,
  exercise,
  submitLabel,
}: {
  t: T;
  action: (form: FormData) => Promise<void>;
  exercise?: Exercise;
  submitLabel: string;
}) {
  return (
    <form action={action} className="form">
      <label>
        {t("admin.ex.type")}
        <select name="type" defaultValue={exercise?.type ?? "gap"}>
          {EXERCISE_TYPES.map((type) => (
            <option key={type} value={type}>
              {t(`admin.ex.type.${type}`)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("admin.ex.prompt")}
        <textarea name="prompt" rows={3} required defaultValue={exercise?.prompt} />
        <small className="muted">{t("admin.ex.promptHint")}</small>
      </label>
      <label>
        {t("admin.ex.options")}
        <textarea name="options" rows={4} defaultValue={exercise?.options.join("\n")} />
        <small className="muted">{t("admin.ex.optionsHint")}</small>
      </label>
      <label>
        {t("admin.ex.answer")}
        <input name="answer" required defaultValue={exercise?.answer} />
        <small className="muted">{t("admin.ex.answerHint")}</small>
      </label>
      <label>
        {t("admin.ex.explanation")}
        <textarea name="explanation" rows={3} defaultValue={exercise?.explanation ?? ""} />
      </label>
      <button type="submit">{submitLabel}</button>
    </form>
  );
}
