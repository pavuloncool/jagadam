import { env } from "cloudflare:workers";
import { getAuth } from "@/lib/auth";

export async function POST(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return Response.redirect(new URL("/logowanie?next=%2Fkoszyk", request.url), 303);
  const podcastId = String((await request.formData()).get("podcastId") ?? "");
  await env.DB.prepare("DELETE FROM cart_items WHERE user_id = ? AND podcast_id = ?").bind(session.user.id, podcastId).run();
  return Response.redirect(new URL("/koszyk", request.url), 303);
}
