import { getAuth } from "@/lib/auth";
import { pickPodcast } from "@/lib/purchases";

/** Wybór podcastu w ramach pakietu lub Kontynuacji (formularz z katalogu). */
export async function POST(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return Response.redirect(new URL("/logowanie?next=%2Fpodcasty", request.url), 303);
  const podcastId = String((await request.formData()).get("podcastId") ?? "");
  const result = await pickPodcast(session.user.id, podcastId);
  const param = result === "done" ? "ok=pick.done" : `error=pick.err${result[0].toUpperCase()}${result.slice(1)}`;
  return Response.redirect(new URL(`/podcasty?${param}`, request.url), 303);
}
