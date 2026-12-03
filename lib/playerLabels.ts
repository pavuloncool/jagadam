/** Klucze tekstów (Sanity) dla playera i ćwiczeń; osobny moduł, bo komponenty są klienckie. */
export const PLAYER_LABEL_KEYS = [
  "player.loading",
  "player.error",
  "player.chapters",
  "player.play",
  "player.pause",
  "player.back5",
  "player.speed",
  "player.selectHint",
  "player.loop",
  "player.shadowing",
  "player.clearSelection",
  "player.selectStart",
  "player.selectDone",
  "player.selectingHint",
] as const;
export type PlayerLabels = Record<(typeof PLAYER_LABEL_KEYS)[number], string>;

export const EXERCISE_LABEL_KEYS = [
  "ex.title",
  "ex.submit",
  "ex.retry",
  "ex.score",
  "ex.correct",
  "ex.wrong",
  "ex.modelAnswer",
  "ex.correctAnswer",
  "ex.explanation",
  "ex.error",
  "ex.gapLabel",
  "ex.signupToCheck",
  "ex.loginToCheck",
] as const;
export type ExerciseLabels = Record<(typeof EXERCISE_LABEL_KEYS)[number], string>;
