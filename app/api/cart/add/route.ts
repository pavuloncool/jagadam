import { env } from "cloudflare:workers";
import { getAuth } from "@/lib/auth";
import { getSellablePodcast } from "@/lib/sale";

/** „Do koszyka” z katalogu: tylko wystawiony podcast, którego kursant nie ma. */
export async function POST(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return Response.redirect(new URL("/logowanie?next=%2Fpodcasty", request.url), 303);
  const podcastId = String((await request.formData()).get("podcastId") ?? "");
  const back = (q: string) => Response.redirect(new URL(`/podcasty?${q}#dokup`, request.url), 303);
  if (!podcastId || !(await getSellablePodcast(podcastId))) return back("error=purchase.errNotForSale");
  const owned = await env.DB.prepare("SELECT 1 FROM entitlements WHERE user_id = ? AND podcast_id = ?")
    .bind(session.user.id, podcastId)
    .first();
  if (owned) return back("error=purchase.errOwned");
  await env.DB.prepare("INSERT OR IGNORE INTO cart_items (user_id, podcast_id) VALUES (?, ?)").bind(session.user.id, podcastId).run();
  return back("ok=catalog.cartAdded");
}
