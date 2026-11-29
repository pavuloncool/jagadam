import { env } from "cloudflare:workers";
import { canAccessPodcast } from "@/lib/access";
import { getAuth } from "@/lib/auth";
import { gradeExercise, listExercises } from "@/lib/exercises";
import { getPodcast } from "@/lib/sanity";

const noStore = { "Cache-Control": "private, no-store" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: noStore });

/**
 * Sprawdza odpowiedzi i dopiero wtedy zwraca poprawne odpowiedzi z wyjaśnieniami.
 * Body: { answers: { [exerciseId]: string } }. Tylko dla zalogowanych; każda próba trafia do exercise_attempts.
 */
export async function POST(request: Request, { params }: { params: Promise<{ podcastId: string }> }) {
  const { podcastId } = await params;
  const session = await getAuth().api.getSession({ headers: request.headers });
  // Sprawdzanie odpowiedzi wymaga konta także przy demo (bez konta: tylko słuchanie, pętla i shadowing).
  if (!session) return json({ error: "unauthorized" }, 401);
  const podcast = await getPodcast(podcastId);
  if (!podcast || !(await canAccessPodcast(session.user, podcast))) return json({ error: "forbidden" }, 403);

  let answers: Record<string, unknown>;
  try {
    answers = ((await request.json()) as { answers?: Record<string, unknown> }).answers ?? {};
  } catch {
    return json({ error: "bad_request" }, 400);
  }

  const exercises = await listExercises(podcastId);
  const results = exercises.map((ex) => {
    const raw = answers[String(ex.id)];
    return gradeExercise(ex, typeof raw === "string" ? raw.slice(0, 2000) : "");
  });

  if (results.length > 0) {
    await env.DB.batch(
      results.map((r) =>
        env.DB.prepare("INSERT INTO exercise_attempts (user_id, exercise_id, answer, correct) VALUES (?, ?, ?, ?)").bind(
          session.user.id,
          r.id,
          r.given,
          r.correct ? 1 : 0,
        ),
      ),
    );
  }

  const graded = results.filter((r) => r.correct !== null);
  return json({ results, score: graded.filter((r) => r.correct).length, total: graded.length });
}
