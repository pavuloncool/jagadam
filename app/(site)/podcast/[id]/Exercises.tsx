"use client";

import { useState } from "react";
import type { ExerciseResult, PublicExercise } from "@/lib/exercises";
import type { ExerciseLabels } from "@/lib/playerLabels";

const GAP_MARKER = "___";
const fill = (text: string, vars: Record<string, number>) => text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

/** Ćwiczenia pod playerem. Odpowiedzi i wyjaśnienia przychodzą z serwera dopiero po wysłaniu. */
export default function Exercises({
  podcastId,
  exercises,
  labels,
  loggedIn,
}: {
  podcastId: string;
  exercises: PublicExercise[];
  labels: ExerciseLabels;
  loggedIn: boolean;
}) {
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [results, setResults] = useState<Map<number, ExerciseResult> | null>(null);
  const [score, setScore] = useState<{ score: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const set = (id: number, v: string) => setAnswers((a) => ({ ...a, [id]: v }));

  const here = `/podcast/${encodeURIComponent(podcastId)}`;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!loggedIn) return;
    setBusy(true);
    setError(false);
    try {
      const res = await fetch(`/api/exercises/${encodeURIComponent(podcastId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { results: ExerciseResult[]; score: number; total: number };
      setResults(new Map(data.results.map((r) => [r.id, r])));
      setScore({ score: data.score, total: data.total });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  function retry() {
    setResults(null);
    setScore(null);
    setAnswers({});
  }

  const done = results !== null;

  return (
    <section>
      <h2>{labels["ex.title"]}</h2>
      <form className="form" onSubmit={submit}>
        <ol className="exercises">
          {exercises.map((ex) => {
            const r = results?.get(ex.id);
            return (
              <li key={ex.id} className="card">
                <fieldset disabled={done || busy}>
                  {ex.type === "gap" && (
                    <p>
                      {ex.prompt.split(GAP_MARKER).map((part, i, arr) => (
                        <span key={i}>
                          {part}
                          {i < arr.length - 1 && i === 0 && (
                            <input
                              size={14}
                              aria-label={labels["ex.gapLabel"]}
                              value={answers[ex.id] ?? ""}
                              onChange={(e) => set(ex.id, e.target.value)}
                              autoComplete="off"
                              autoCapitalize="off"
                              spellCheck={false}
                            />
                          )}
                          {i < arr.length - 1 && i > 0 && GAP_MARKER}
                        </span>
                      ))}
                    </p>
                  )}
                  {ex.type === "choice" && (
                    <>
                      <legend>{ex.prompt}</legend>
                      {ex.options.map((o) => (
                        <label key={o} className="check">
                          <input
                            type="radio"
                            name={`ex${ex.id}`}
                            value={o}
                            checked={answers[ex.id] === o}
                            onChange={() => set(ex.id, o)}
                          />{" "}
                          {o}
                        </label>
                      ))}
                    </>
                  )}
                  {ex.type === "open" && (
                    <label>
                      {ex.prompt}
                      <textarea rows={3} value={answers[ex.id] ?? ""} onChange={(e) => set(ex.id, e.target.value)} />
                    </label>
                  )}
                </fieldset>
                {r && <Result r={r} labels={labels} />}
              </li>
            );
          })}
        </ol>
        {error && (
          <p className="error" role="alert">
            {labels["ex.error"]}
          </p>
        )}
        {score && score.total > 0 && (
          <p className="notice">{fill(labels["ex.score"], { score: score.score, total: score.total })}</p>
        )}
        <div className="row">
          {!done && loggedIn && (
            <button type="submit" disabled={busy}>
              {labels["ex.submit"]}
            </button>
          )}
          {!loggedIn && (
            <>
              <a className="button" href={`/rejestracja?next=${encodeURIComponent(here)}`}>
                {labels["ex.signupToCheck"]}
              </a>
              <a href={`/logowanie?next=${encodeURIComponent(here)}`}>{labels["ex.loginToCheck"]}</a>
            </>
          )}
          {done && (
            <button type="button" onClick={retry}>
              {labels["ex.retry"]}
            </button>
          )}
        </div>
      </form>
    </section>
  );
}

function Result({ r, labels }: { r: ExerciseResult; labels: ExerciseLabels }) {
  return (
    <div className={r.correct === false ? "preview error-line" : "preview"}>
      {r.correct === true && <p>{labels["ex.correct"]}</p>}
      {r.correct === false && (
        <p>
          {labels["ex.wrong"]} {labels["ex.correctAnswer"]}: <strong>{r.answer}</strong>
        </p>
      )}
      {r.correct === null && (
        <p>
          {labels["ex.modelAnswer"]}: <strong>{r.answer}</strong>
        </p>
      )}
      {r.explanation && (
        <p className="muted">
          {labels["ex.explanation"]}: {r.explanation}
        </p>
      )}
    </div>
  );
}
