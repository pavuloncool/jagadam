import { env } from "cloudflare:workers";

export const EXERCISE_TYPES = ["gap", "choice", "open"] as const;
export type ExerciseType = (typeof EXERCISE_TYPES)[number];

/** Znacznik luki w ćwiczeniu typu gap. */
export const GAP_MARKER = "___";

export type Exercise = {
  id: number;
  podcast_id: string;
  order: number;
  type: ExerciseType;
  prompt: string;
  options: string[];
  answer: string;
  explanation: string | null;
};

type Row = Omit<Exercise, "options"> & { options: string | null };

const parse = (r: Row): Exercise => ({ ...r, options: r.options ? (JSON.parse(r.options) as string[]) : [] });

export async function listExercises(podcastId: string) {
  const { results } = await env.DB.prepare(
    `SELECT id, podcast_id, "order", type, prompt, options, answer, explanation
     FROM exercises WHERE podcast_id = ? ORDER BY "order", id`,
  )
    .bind(podcastId)
    .all<Row>();
  return results.map(parse);
}

export type ExerciseInput = {
  type: ExerciseType;
  prompt: string;
  options: string[];
  answer: string;
  explanation: string | null;
};

/** Zwraca klucz tekstu błędu (Sanity) albo poprawne dane. */
export function validateExercise(form: FormData): { error: string } | { data: ExerciseInput } {
  const type = String(form.get("type") ?? "") as ExerciseType;
  const prompt = String(form.get("prompt") ?? "").trim();
  const answer = String(form.get("answer") ?? "").trim();
  const explanation = String(form.get("explanation") ?? "").trim() || null;
  const options = String(form.get("options") ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  if (!EXERCISE_TYPES.includes(type)) return { error: "admin.ex.errType" };
  if (!prompt) return { error: "admin.ex.errPrompt" };
  if (!answer) return { error: "admin.ex.errAnswer" };
  if (type === "gap" && !prompt.includes(GAP_MARKER)) return { error: "admin.ex.errGap" };
  if (type === "choice") {
    if (options.length < 2) return { error: "admin.ex.errOptions" };
    if (!options.includes(answer)) return { error: "admin.ex.errChoiceAnswer" };
  }
  return { data: { type, prompt, options: type === "choice" ? options : [], answer, explanation } };
}

// --- Dla ucznia ------------------------------------------------------------------------

/** Ćwiczenie bez odpowiedzi i wyjaśnienia: tylko to może trafić do przeglądarki przed wysłaniem. */
export type PublicExercise = Pick<Exercise, "id" | "type" | "prompt" | "options">;

export const toPublic = ({ id, type, prompt, options }: Exercise): PublicExercise => ({ id, type, prompt, options });

export type ExerciseResult = {
  id: number;
  /** null dla pytania otwartego: pokazujemy wzorcową odpowiedź, bez oceny. */
  correct: boolean | null;
  given: string;
  answer: string;
  explanation: string | null;
};

/** Porównanie odporne na wielkość liter, spacje, końcową interpunkcję i rodzaj apostrofu. */
export function normalizeAnswer(s: string) {
  return s
    .normalize("NFKC")
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/[“”]/g, '"')
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.!?,;:]+$/, "")
    .trim();
}

export function gradeExercise(ex: Exercise, given: string): ExerciseResult {
  const g = normalizeAnswer(given);
  let correct: boolean | null;
  if (ex.type === "open") correct = null;
  else if (ex.type === "gap") correct = ex.answer.split("|").some((a) => normalizeAnswer(a) === g && g !== "");
  else correct = normalizeAnswer(ex.answer) === g && g !== "";
  // Dla luki pokazujemy pierwszą dopuszczalną odpowiedź.
  const answer = ex.type === "gap" ? ex.answer.split("|")[0].trim() : ex.answer;
  return { id: ex.id, correct, given, answer, explanation: ex.explanation };
}
